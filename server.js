const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

const DATA_DIR = path.join(__dirname, 'data');
const SEED_PATH = path.join(DATA_DIR, 'seed.json');
const IS_SERVERLESS = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
const STORE_PATH = IS_SERVERLESS
  ? path.join('/tmp', 'masala-store.json')
  : path.join(DATA_DIR, 'store.json');

const SEED_DATA = require('./data/seed.json');
let memoryStore = null;

const ORDER_STAGES = [
  'Order Placed',
  'Packed at Hub',
  'Shipped',
  'Out for Delivery',
  'Delivered'
];

// In-memory OTP store (demo flow with 5-minute expiry)
const pendingOtps = new Map();

function cloneSeed() {
  try {
    if (fs.existsSync(SEED_PATH)) {
      return JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
    }
  } catch (_err) {
    // Fall back to bundled seed JSON
  }
  return JSON.parse(JSON.stringify(SEED_DATA));
}

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      return JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    }
    const seed = cloneSeed();
    saveStore(seed);
    return seed;
  } catch (_err) {
    if (!memoryStore) memoryStore = cloneSeed();
    return memoryStore;
  }
}

function saveStore(store) {
  memoryStore = store;
  try {
    const dir = path.dirname(STORE_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (_err) {
    // Read-only filesystem fallback: keep updated state in memory
  }
}

function isProductOOS(product) {
  return Boolean(product.outOfStock || product.stock <= 0);
}

function calculateBill(store, items, couponCode) {
  let subtotal = 0;
  const resolvedItems = [];

  for (const entry of items || []) {
    const product = store.products.find((p) => p.id === Number(entry.productId));
    const qty = Math.floor(Number(entry.qty) || 0);
    if (!product || qty <= 0 || isProductOOS(product)) continue;
    const clampedQty = Math.min(qty, product.stock);
    subtotal += product.price * clampedQty;
    resolvedItems.push({
      productId: product.id,
      name: product.name,
      pack: product.pack,
      price: product.price,
      qty: clampedQty
    });
  }

  const cfg = store.storeConfig;
  const delivery = subtotal === 0 || subtotal >= cfg.freeDeliveryThreshold ? 0 : cfg.deliveryFee;

  let discount = 0;
  let appliedCoupon = null;
  const normalizedCode = String(couponCode || '').trim().toUpperCase();
  if (normalizedCode && store.coupons[normalizedCode]) {
    const coupon = store.coupons[normalizedCode];
    if (coupon.type === 'percent') {
      discount = Math.round((subtotal * coupon.value) / 100);
    } else if (coupon.type === 'flat') {
      discount = Math.min(subtotal, coupon.value);
    }
    appliedCoupon = normalizedCode;
  }

  const total = Math.max(0, subtotal + delivery - discount);
  return { subtotal, delivery, discount, total, appliedCoupon, resolvedItems };
}

function formatOrderDate(date) {
  return `Today, ${date.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  })}`;
}

app.use(express.json({ limit: '1mb' }));

app.get('/favicon.ico', (_req, res) => res.status(204).end());

// Serve Lucide icons locally without relying on external CDN
app.get('/vendor/lucide.min.js', (_req, res) => {
  res.sendFile(path.join(__dirname, 'node_modules', 'lucide', 'dist', 'umd', 'lucide.min.js'));
});

app.use(express.static(path.join(__dirname, 'public')));

// =========================================================================
// CUSTOMER STOREFRONT REST API
// =========================================================================

app.get('/api/bootstrap', (_req, res) => {
  const store = loadStore();
  res.json({
    storeConfig: store.storeConfig,
    orderStages: ORDER_STAGES,
    products: store.products,
    wishlist: store.wishlist,
    orders: store.orders,
    coupons: Object.keys(store.coupons)
  });
});

app.get('/api/products', (req, res) => {
  const store = loadStore();
  const category = String(req.query.category || 'All');
  const query = String(req.query.q || '').toLowerCase().trim();
  const inStockOnly = req.query.inStock === 'true';
  const wishlistOnly = req.query.wishlistOnly === 'true';
  const sort = String(req.query.sort || 'featured');

  let list = store.products.filter((p) => {
    if (category !== 'All' && p.category !== category) return false;
    if (wishlistOnly && !store.wishlist.includes(p.id)) return false;
    if (inStockOnly && isProductOOS(p)) return false;
    if (
      query &&
      !(
        p.name.toLowerCase().includes(query) ||
        p.hindi.toLowerCase().includes(query) ||
        p.category.toLowerCase().includes(query)
      )
    ) {
      return false;
    }
    return true;
  });

  if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
  else if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
  else if (sort === 'rating') list.sort((a, b) => b.rating - a.rating);
  else if (sort === 'discount') {
    list.sort((a, b) => (b.mrp - b.price) / b.mrp - (a.mrp - a.price) / a.mrp);
  }

  res.json({ products: list, total: list.length });
});

app.get('/api/products/:id', (req, res) => {
  const store = loadStore();
  const product = store.products.find((p) => p.id === Number(req.params.id));
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }
  res.json({ product });
});

app.post('/api/wishlist/toggle', (req, res) => {
  const productId = Number(req.body.productId);
  const store = loadStore();
  const product = store.products.find((p) => p.id === productId);
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }

  let saved = false;
  if (store.wishlist.includes(productId)) {
    store.wishlist = store.wishlist.filter((id) => id !== productId);
    saved = false;
  } else {
    store.wishlist.push(productId);
    saved = true;
  }

  saveStore(store);
  res.json({ wishlist: store.wishlist, saved });
});

app.post('/api/coupons/validate', (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  const subtotal = Math.max(0, Number(req.body.subtotal) || 0);
  const store = loadStore();
  const coupon = store.coupons[code];

  if (!coupon) {
    return res.status(400).json({ error: 'Invalid coupon. Try MASALA10 or FRESH20' });
  }

  const discount =
    coupon.type === 'percent'
      ? Math.round((subtotal * coupon.value) / 100)
      : Math.min(subtotal, coupon.value);

  res.json({ code, coupon, discount });
});

app.post('/api/auth/send-otp', (req, res) => {
  const mobile = String(req.body.mobile || '').replace(/\D/g, '');
  if (mobile.length !== 10) {
    return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number' });
  }

  const otp = String(crypto.randomInt(1000, 10000));
  pendingOtps.set(mobile, {
    otp,
    expiresAt: Date.now() + 5 * 60 * 1000
  });

  // Returned for interactive storefront demo preview (connect an SMS gateway in production)
  res.json({ mobile, demoOtp: otp, expiresInSeconds: 300 });
});

app.post('/api/auth/verify-otp', (req, res) => {
  const mobile = String(req.body.mobile || '').replace(/\D/g, '');
  const enteredOtp = String(req.body.otp || '').trim();
  const record = pendingOtps.get(mobile);

  if (!record || Date.now() > record.expiresAt) {
    return res.status(400).json({ error: 'OTP expired. Please request a new OTP.' });
  }

  if (enteredOtp !== record.otp) {
    return res.status(400).json({ error: `Incorrect OTP. Demo OTP is ${record.otp}` });
  }

  pendingOtps.delete(mobile);

  const store = loadStore();
  const existing = store.customers.find((c) => c.mobile === mobile);
  const user = existing
    ? {
        name: existing.name,
        mobile: existing.mobile,
        address: existing.address || '',
        city: existing.city || '',
        pin: existing.pin || ''
      }
    : {
        name: 'Spice Lover',
        mobile,
        address: '',
        city: '',
        pin: ''
      };

  res.json({ user, verified: true });
});

app.post('/api/auth/address', (req, res) => {
  const mobile = String(req.body.mobile || '').replace(/\D/g, '');
  const name = String(req.body.name || '').trim() || 'Customer';
  const address = String(req.body.address || '').trim();
  const city = String(req.body.city || '').trim();
  const pin = String(req.body.pin || '').replace(/\D/g, '').slice(0, 6);

  if (!mobile || mobile.length !== 10) {
    return res.status(400).json({ error: 'Valid mobile number is required' });
  }
  if (!address || !city || !pin) {
    return res.status(400).json({ error: 'Please fill your delivery address or click Use Current Location' });
  }

  const store = loadStore();
  const existing = store.customers.find((c) => c.mobile === mobile);
  if (existing) {
    existing.name = name;
    existing.address = address;
    existing.city = city;
    existing.pin = pin;
  } else {
    store.customers.unshift({
      name,
      mobile,
      address,
      city,
      pin,
      ordersCount: 0
    });
  }

  saveStore(store);
  res.json({ user: { name, mobile, address, city, pin } });
});

app.get('/api/orders', (_req, res) => {
  const store = loadStore();
  res.json({ orders: store.orders, orderStages: ORDER_STAGES });
});

app.post('/api/orders', (req, res) => {
  const { items, couponCode, paymentMethod, user } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Add some masale to your cart first!' });
  }

  const store = loadStore();
  const bill = calculateBill(store, items, couponCode);
  if (bill.resolvedItems.length === 0) {
    return res.status(400).json({ error: 'Selected items are currently out of stock.' });
  }

  // Decrement stock safely
  for (const item of bill.resolvedItems) {
    const product = store.products.find((p) => p.id === item.productId);
    if (product) {
      product.stock = Math.max(0, product.stock - item.qty);
      if (product.stock === 0) product.outOfStock = true;
    }
  }

  const customerName = String(user?.name || 'Guest User').trim();
  const mobile = String(user?.mobile || '9876543210').replace(/\D/g, '') || '9876543210';
  const address = user?.address
    ? `${user.address}, ${user.city || ''} ${user.pin || ''}`.replace(/\s+/g, ' ').trim()
    : 'Surajgarh, Rajasthan 333029';

  const newOrder = {
    id: `MSL-${crypto.randomInt(85000, 99999)}`,
    customerName,
    mobile,
    address,
    items: bill.resolvedItems.map((it) => ({ name: it.name, qty: it.qty, price: it.price })),
    total: bill.total,
    paymentMethod: String(paymentMethod || 'Razorpay'),
    statusIndex: 0,
    date: formatOrderDate(new Date())
  };

  store.orders.unshift(newOrder);

  const customer = store.customers.find((c) => c.mobile === mobile);
  if (customer) {
    customer.ordersCount = (customer.ordersCount || 0) + 1;
  }

  saveStore(store);

  res.status(201).json({
    order: newOrder,
    products: store.products,
    orders: store.orders
  });
});

app.post('/api/notify', (req, res) => {
  const productId = Number(req.body.productId);
  const mobile = String(req.body.mobile || '').replace(/\D/g, '');
  const store = loadStore();
  const product = store.products.find((p) => p.id === productId);
  if (!product) {
    return res.status(404).json({ error: 'Product not found' });
  }

  store.notifications = store.notifications || [];
  store.notifications.push({
    productId,
    productName: product.name,
    mobile: mobile || null,
    createdAt: new Date().toISOString()
  });
  saveStore(store);

  res.json({ ok: true, message: `We will notify you on WhatsApp/SMS when ${product.name} is back in stock!` });
});

// Storefront SPA routes
const STORE_ROUTES = ['/', '/orders', '/cart', '/login', '/product/:id'];
app.get(STORE_ROUTES, (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Fallback for unknown routes -> storefront home
app.use((_req, res) => {
  res.redirect('/');
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`masala.com storefront running at http://localhost:${PORT}`);
  });
}

module.exports = app;
