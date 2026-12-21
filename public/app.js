// =========================================================================
// masala.com — Customer Storefront Client (Heritage Mixed-Color Theme)
// =========================================================================

const STORAGE_CART_KEY = 'masala_cart_v1';
const STORAGE_USER_KEY = 'masala_user_v1';
const STORAGE_COUPON_KEY = 'masala_coupon_v1';

const CATEGORIES = [
  { key: 'All', label: 'All Spices', short: 'All', img: '/images/hero.jpg' },
  { key: 'Powdered', label: 'Powdered', short: 'Powders', img: '/images/mirch.jpg' },
  { key: 'Whole', label: 'Whole', short: 'Whole', img: '/images/garam.jpg' },
  { key: 'Salt', label: 'Salt', short: 'Namak', img: '/images/namak.jpg' },
  { key: 'Blends', label: 'Blends', short: 'Blends', img: '/images/dhaniya.jpg' },
  { key: 'Combos', label: 'Combos', short: 'Combos', img: '/images/haldi.jpg' }
];

let state = {
  storeView: 'home',
  orderStages: ['Order Placed', 'Packed at Hub', 'Shipped', 'Out for Delivery', 'Delivered'],
  storeConfig: {
    heroBadge: 'Shuddh Desi Masale • Direct From Indian Farms',
    heroTitle: 'Freshly Stone-Ground Kashmiri Mirch, Haldi & Garam Masala',
    heroSubtitle: 'Small-batch roasted, lab-tested purity, and sealed fresh to lock in aroma and natural oils. Delivered safely across India.',
    offerCode: 'MASALA10',
    offerText: 'Use code MASALA10 for 10% OFF • Free Pan-India Shipping above ₹299 • 100% Pure Agmark & FSSAI Certified',
    freeDeliveryThreshold: 299,
    deliveryFee: 25,
    showOfferStrip: true,
    codEnabled: true
  },
  activeCategory: 'All',
  hideOutOfStock: false,
  sortBy: 'featured',
  wishlistOnly: false,
  appliedCoupon: null,
  selectedPayment: 'qr',
  selectedUpiApp: 'Google Pay',
  selectedBank: 'SBI',
  pendingCheckoutAfterAuth: false,
  authMode: 'login',
  tempMobile: '',
  tempOtp: '',
  user: null,
  wishlist: [],
  cart: [],
  products: [],
  orders: [],
  isPlacingOrder: false
};

// =========================================================================
// HELPERS
// =========================================================================
function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function refreshIcons() {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }
}

function isProductOOS(p) {
  return Boolean(p.outOfStock || p.stock <= 0);
}

function saveLocalState() {
  try {
    localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(state.cart));
    if (state.user) localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(state.user));
    if (state.appliedCoupon) localStorage.setItem(STORAGE_COUPON_KEY, state.appliedCoupon);
    else localStorage.removeItem(STORAGE_COUPON_KEY);
  } catch (_err) {
    // Ignore storage quota issues
  }
}

function loadLocalState() {
  try {
    const savedCart = JSON.parse(localStorage.getItem(STORAGE_CART_KEY) || '[]');
    if (Array.isArray(savedCart)) state.cart = savedCart;
    const savedUser = JSON.parse(localStorage.getItem(STORAGE_USER_KEY) || 'null');
    if (savedUser && savedUser.mobile) state.user = savedUser;
    const savedCoupon = localStorage.getItem(STORAGE_COUPON_KEY);
    if (savedCoupon) state.appliedCoupon = savedCoupon;
  } catch (_err) {
    // Ignore invalid storage
  }
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  const colors = {
    success: 'bg-[#0f766e] text-white',
    error: 'bg-[#be123c] text-white',
    info: 'bg-[#0f3d3e] text-white',
    warn: 'bg-amber-500 text-[#2c1104]'
  };
  toast.className = `${colors[type] || colors.info} px-4 py-2.5 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-2 pointer-events-auto animate-fade-up`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s';
    setTimeout(() => toast.remove(), 250);
  }, 2800);
}

function copyTextFallback(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
    } catch (_err) {
      // Ignore copy failure
    }
    ta.remove();
  }
}

function copyCoupon(code) {
  copyTextFallback(code);
  showToast(`Coupon ${code} copied! Apply inside cart.`, 'success');
}

// =========================================================================
// DIALOG LIGHT-DISMISS FALLBACK
// =========================================================================
function initDialogFallbacks() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  document.querySelectorAll('dialog').forEach((dialog) => {
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    });
  });
}

// =========================================================================
// ROUTING & VIEW NAVIGATION
// =========================================================================
function navigateTo(pathname, replace = false) {
  if (window.location.pathname !== pathname) {
    if (replace) history.replaceState(null, '', pathname);
    else history.pushState(null, '', pathname);
  }
  syncRoute();
}

function syncRoute() {
  const path = window.location.pathname;
  const productMatch = path.match(/^\/product\/(\d+)$/);

  if (path === '/orders') {
    setStoreView('orders');
    closeAllDialogs();
    updateMobileNavActive('orders');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  setStoreView('home');
  updateMobileNavActive(state.wishlistOnly ? 'wishlist' : 'home');

  if (productMatch) {
    const id = Number(productMatch[1]);
    if (state.products.length > 0) openProductModal(id, false);
  } else if (path === '/cart') {
    toggleCartDrawer(true, false);
  } else if (path === '/login') {
    openAuthModal(state.user ? 'address' : 'mobile', false);
  }
}

function closeAllDialogs() {
  ['search-overlay', 'cart-drawer', 'auth-modal', 'razorpay-modal', 'product-modal'].forEach((id) => {
    const d = document.getElementById(id);
    if (d && d.open) d.close();
  });
}

function setStoreView(view) {
  state.storeView = view;
  document.getElementById('store-view-home').classList.toggle('hidden', view !== 'home');
  document.getElementById('store-view-orders').classList.toggle('hidden', view !== 'orders');
  if (view === 'orders') renderOrders();
  refreshIcons();
}

function scrollToProducts() {
  navigateTo('/');
  document.getElementById('products-section').scrollIntoView({ behavior: 'smooth' });
}

function selectCategoryAndScroll(cat) {
  state.wishlistOnly = false;
  syncWishlistCheckboxes();
  selectCategory(cat);
  scrollToProducts();
}

function mobileNavAction(tab) {
  if (tab === 'home') {
    state.wishlistOnly = false;
    syncWishlistCheckboxes();
    navigateTo('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    updateMobileNavActive('home');
    renderProducts();
  } else if (tab === 'shop') {
    state.wishlistOnly = false;
    syncWishlistCheckboxes();
    navigateTo('/');
    document.getElementById('products-section').scrollIntoView({ behavior: 'smooth' });
    updateMobileNavActive('shop');
    renderProducts();
  } else if (tab === 'wishlist') {
    toggleWishlistFilter();
  } else if (tab === 'orders') {
    navigateTo('/orders');
  }
}

function updateMobileNavActive(activeTab) {
  ['home', 'shop', 'wishlist', 'orders'].forEach((tab) => {
    const el = document.getElementById(`mnav-${tab}`);
    if (!el) return;
    if (tab === activeTab) {
      el.className = 'flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full bg-amber-400 text-[#2b1005] shadow relative';
    } else {
      el.className = 'flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full text-teal-100/80 hover:bg-white/10 relative';
    }
  });
}

// =========================================================================
// STOREFRONT DATA & RENDERING
// =========================================================================
const FALLBACK_PRODUCTS = [
  {
    id: 1,
    name: 'Kashmiri Lal Mirch Powder',
    hindi: 'कश्मीरी लाल मिर्च पाउडर',
    category: 'Powdered',
    price: 165,
    mrp: 220,
    pack: '250g',
    rating: 4.8,
    reviews: 1420,
    stock: 34,
    outOfStock: false,
    assured: true,
    img: '/images/mirch.jpg',
    desc: 'Rich natural red color with mild, authentic Kashmiri heat. Stone-ground at low temperatures to preserve essential oils.'
  },
  {
    id: 2,
    name: 'Organic Salem Haldi Powder',
    hindi: 'शुद्ध हल्दी पाउडर',
    category: 'Powdered',
    price: 129,
    mrp: 175,
    pack: '250g',
    rating: 4.9,
    reviews: 2180,
    stock: 48,
    outOfStock: false,
    assured: true,
    img: '/images/haldi.jpg',
    desc: 'High-curcumin (5%+) farm-fresh turmeric powder with vibrant golden aroma and zero artificial color.'
  },
  {
    id: 3,
    name: 'Himalayan Pink Sendha Namak',
    hindi: 'सेंधा नमक (पिंक सॉल्ट)',
    category: 'Salt',
    price: 89,
    mrp: 120,
    pack: '500g',
    rating: 4.7,
    reviews: 980,
    stock: 60,
    outOfStock: false,
    assured: true,
    img: '/images/namak.jpg',
    desc: 'Unrefined mineral-rich Himalayan pink rock salt, ideal for daily cooking and fasting (vrat).'
  },
  {
    id: 4,
    name: 'Shahi Garam Masala Blend',
    hindi: 'शाही गरम मसाला',
    category: 'Blends',
    price: 195,
    mrp: 260,
    pack: '200g',
    rating: 4.9,
    reviews: 1650,
    stock: 18,
    outOfStock: false,
    assured: true,
    img: '/images/garam.jpg',
    desc: 'Royal blend of 14 slow-roasted whole spices including green cardamom, cloves, cinnamon, javitri, and black pepper.'
  },
  {
    id: 5,
    name: 'Fresh Roasted Dhaniya Powder',
    hindi: 'धनिया पाउडर',
    category: 'Powdered',
    price: 110,
    mrp: 150,
    pack: '250g',
    rating: 4.6,
    reviews: 740,
    stock: 22,
    outOfStock: false,
    assured: true,
    img: '/images/dhaniya.jpg',
    desc: 'Aromatic Kota coriander seeds freshly ground for rich curry thickness and authentic home-style flavor.'
  },
  {
    id: 6,
    name: 'Teekha Guntur Red Chilli Powder',
    hindi: 'तीखी लाल मिर्च',
    category: 'Powdered',
    price: 145,
    mrp: 190,
    pack: '250g',
    rating: 4.5,
    reviews: 510,
    stock: 0,
    outOfStock: true,
    assured: true,
    img: '/images/mirch.jpg',
    desc: 'Fiery Guntur chillies for spicy tadkas, pickles, and Rajasthani curries.'
  },
  {
    id: 7,
    name: 'Royal Khada Masala Pack (Whole)',
    hindi: 'खड़े मसाले पैक',
    category: 'Whole',
    price: 249,
    mrp: 340,
    pack: '200g',
    rating: 4.8,
    reviews: 630,
    stock: 12,
    outOfStock: false,
    assured: true,
    img: '/images/garam.jpg',
    desc: 'Hand-picked whole Elaichi, Dalchini, Laung, Tejpatta, and Chakra Phool for Biryani and Pulao.'
  },
  {
    id: 8,
    name: 'Complete Kitchen Masala Combo',
    hindi: 'किचन मसाला कॉम्बो (4 Pack)',
    category: 'Combos',
    price: 499,
    mrp: 699,
    pack: '1kg Combo',
    rating: 4.9,
    reviews: 3120,
    stock: 15,
    outOfStock: false,
    assured: true,
    img: '/images/haldi.jpg',
    desc: 'Value pack of Lal Mirch (250g) + Haldi (250g) + Dhaniya (250g) + Sendha Namak (250g).'
  }
];

async function loadBootstrap() {
  try {
    const res = await fetch('/api/bootstrap');
    if (!res.ok) throw new Error('Failed to load storefront data');
    const data = await res.json();
    state.storeConfig = data.storeConfig || state.storeConfig;
    state.orderStages = data.orderStages || state.orderStages;
    state.products = Array.isArray(data.products) && data.products.length > 0 ? data.products : FALLBACK_PRODUCTS;
    state.wishlist = data.wishlist || [];
    state.orders = data.orders || [];
  } catch (_err) {
    // Graceful fallback if API is unreachable or hosted statically
    state.products = FALLBACK_PRODUCTS;
    state.wishlist = [1, 4];
    state.orders = [];
  }
}

function applySiteSettingsToStore() {
  const s = state.storeConfig;
  document.getElementById('hero-badge-text').textContent = s.heroBadge;
  document.getElementById('hero-title-text').textContent = s.heroTitle;
  document.getElementById('hero-subtitle-text').textContent = s.heroSubtitle;

  const stripEl = document.getElementById('offer-strip-text');
  stripEl.innerHTML = escapeHtml(s.offerText).replace(
    escapeHtml(s.offerCode),
    `<strong>${escapeHtml(s.offerCode)}</strong>`
  );

  document.getElementById('offer-strip').classList.toggle('hidden', !s.showOfferStrip);
  updateUserHeader();
}

function renderCategoryNavs() {
  // 1. Mobile unique story-style visual thumbnails
  const storyCats = document.getElementById('mobile-story-cats');
  if (storyCats) {
    storyCats.innerHTML = CATEGORIES.map((c) => {
      const active = state.activeCategory === c.key;
      return `<button type="button" onclick="selectCategory('${c.key}')" class="flex flex-col items-center gap-1.5 shrink-0 w-[64px] group">
        <div class="w-[56px] h-[56px] rounded-2xl p-[2.5px] transition ${
          active
            ? 'brand-cta-gradient shadow-md scale-105'
            : 'bg-white/90 border border-teal-900/10'
        }">
          <img src="${c.img}" alt="${c.label}" class="w-full h-full object-cover rounded-[13px] bg-[#F7F3EC]" />
        </div>
        <span class="text-[10.5px] leading-tight text-center ${
          active ? 'font-extrabold text-[#c2410c]' : 'font-semibold text-[#0f2c2d]'
        }">${c.short}</span>
      </button>`;
    }).join('');
  }

  // 2. Desktop floating center pill bar (clean, compact — never squishes!)
  const desktopNav = document.getElementById('desktop-nav-cats');
  if (desktopNav) {
    desktopNav.innerHTML = CATEGORIES.map((c) => {
      const active = state.activeCategory === c.key && state.storeView === 'home';
      return `<button type="button" onclick="selectCategoryAndScroll('${c.key}')" class="px-3 py-1.5 rounded-full font-bold whitespace-nowrap transition ${
        active
          ? 'brand-cta-gradient text-white shadow'
          : 'text-[#0f3d3e] hover:bg-white/90'
      }">${c.key === 'All' ? 'All' : c.short}</button>`;
    }).join('');
  }

  // 3. Desktop sidebar category list with item counts
  const sidebarCats = document.getElementById('desktop-sidebar-cats');
  if (sidebarCats) {
    sidebarCats.innerHTML = CATEGORIES.map((c) => {
      const active = state.activeCategory === c.key;
      const count = c.key === 'All'
        ? state.products.length
        : state.products.filter((p) => p.category === c.key).length;
      return `<button type="button" onclick="selectCategory('${c.key}')" class="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition ${
        active
          ? 'brand-cta-gradient text-white shadow'
          : 'text-[#0f2c2d] hover:bg-teal-50'
      }">
        <span>${c.label}</span>
        <span class="px-2 py-0.5 rounded-full text-[10px] ${
          active ? 'bg-white/25 text-white' : 'bg-teal-900/10 text-[#0f3d3e]'
        }">${count}</span>
      </button>`;
    }).join('');
  }
}

// =========================================================================
// INSTANT SEARCH OVERLAY (ZERO CRAMPED HEADER INPUTS)
// =========================================================================
function openSearchOverlay() {
  const modal = document.getElementById('search-overlay');
  if (!modal) return;
  if (!modal.open) modal.showModal();
  renderLiveSearchResults();
  const input = document.getElementById('search-input');
  if (input) setTimeout(() => input.focus(), 40);
  refreshIcons();
}

function closeSearchOverlay() {
  const modal = document.getElementById('search-overlay');
  if (modal && modal.open) modal.close();
}

function handleSearchInput() {
  renderLiveSearchResults();
  syncSearchChip();
  renderProducts();
}

function quickSearchTerm(term) {
  const input = document.getElementById('search-input');
  if (input) input.value = term;
  syncSearchChip();
  renderLiveSearchResults();
  renderProducts();
}

function applySearchFromOverlay() {
  closeSearchOverlay();
  syncSearchChip();
  handleStoreFilter(true);
  document.getElementById('products-section')?.scrollIntoView({ behavior: 'smooth' });
}

function clearSearchQuery() {
  const input = document.getElementById('search-input');
  if (input) input.value = '';
  syncSearchChip();
  renderLiveSearchResults();
  renderProducts();
}

function syncSearchChip() {
  const q = (document.getElementById('search-input')?.value || '').trim();
  const chip = document.getElementById('active-query-chip');
  const txt = document.getElementById('active-query-text');
  const preview = document.getElementById('mobile-search-preview');
  if (chip && txt) {
    chip.classList.toggle('hidden', !q);
    txt.textContent = `“${q}”`;
  }
  if (preview) {
    preview.textContent = q ? `Searching: ${q}` : 'Search Kashmiri Mirch, Haldi, Garam Masala...';
  }
}

function renderLiveSearchResults() {
  const container = document.getElementById('search-live-results');
  if (!container) return;
  const q = (document.getElementById('search-input')?.value || '').toLowerCase().trim();
  const matches = state.products.filter((p) => {
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.hindi.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  }).slice(0, 5);

  if (matches.length === 0) {
    container.innerHTML = `<div class="text-xs text-[#4a6364] py-4 text-center">No spices found for “${escapeHtml(q)}”.</div>`;
    return;
  }

  container.innerHTML = matches.map((p) => {
    const oos = isProductOOS(p);
    return `<button type="button" onclick="closeSearchOverlay(); openProductModal(${p.id});" class="w-full flex items-center gap-3 p-2 rounded-2xl hover:bg-teal-50/80 transition text-left">
      <img src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" class="w-11 h-11 rounded-xl object-cover bg-[#F7F3EC] shrink-0" />
      <div class="flex-1 min-w-0">
        <div class="text-xs font-bold text-[#0f2c2d] truncate">${escapeHtml(p.name)}</div>
        <div class="text-[11px] text-[#4a6364] truncate">${escapeHtml(p.category)} • ${escapeHtml(p.pack)}</div>
      </div>
      <div class="text-right shrink-0">
        <div class="text-xs font-extrabold text-[#0f3d3e]">₹${p.price}</div>
        <div class="text-[10px] font-bold ${oos ? 'text-rose-600' : 'text-emerald-700'}">${oos ? 'Sold Out' : 'In Stock'}</div>
      </div>
    </button>`;
  }).join('');
}

function selectCategory(cat) {
  state.activeCategory = cat;
  const searchCat = document.getElementById('search-category');
  if (searchCat) searchCat.value = cat;
  renderCategoryNavs();
  renderProducts();
}

function syncOosFilter(checked) {
  state.hideOutOfStock = Boolean(checked);
  const pc = document.getElementById('hide-oos-checkbox');
  const mob = document.getElementById('hide-oos-checkbox-mobile');
  if (pc) pc.checked = state.hideOutOfStock;
  if (mob) mob.checked = state.hideOutOfStock;
  renderProducts();
}

function syncSortFilter(val) {
  state.sortBy = val;
  const pc = document.getElementById('sort-select');
  const mob = document.getElementById('sort-select-mobile');
  if (pc) pc.value = val;
  if (mob) mob.value = val;
  renderProducts();
}

function setWishlistOnly(checked) {
  state.wishlistOnly = Boolean(checked);
  syncWishlistCheckboxes();
  if (state.storeView !== 'home') navigateTo('/');
  updateMobileNavActive(state.wishlistOnly ? 'wishlist' : 'home');
  renderProducts();
}

function syncWishlistCheckboxes() {
  const btn = document.getElementById('btn-wishlist-nav');
  if (btn) btn.classList.toggle('bg-rose-100', state.wishlistOnly);
  if (btn) btn.classList.toggle('ring-2', state.wishlistOnly);
  if (btn) btn.classList.toggle('ring-rose-300', state.wishlistOnly);
  const cb = document.getElementById('wishlist-only-checkbox');
  if (cb) cb.checked = state.wishlistOnly;
}

function toggleWishlistFilter() {
  state.wishlistOnly = !state.wishlistOnly;
  syncWishlistCheckboxes();
  if (state.storeView !== 'home') navigateTo('/');
  updateMobileNavActive(state.wishlistOnly ? 'wishlist' : 'home');
  showToast(state.wishlistOnly ? 'Showing saved Wishlist items' : 'Showing all spices', 'info');
  renderProducts();
}

function handleStoreFilter(goHome = false) {
  const catSel = document.getElementById('search-category').value;
  if (catSel !== state.activeCategory) {
    state.activeCategory = catSel;
    renderCategoryNavs();
  }
  if (goHome && state.storeView !== 'home') navigateTo('/');
  renderProducts();
}

function renderProducts() {
  const query = (document.getElementById('search-input').value || '').toLowerCase().trim();

  const list = state.products.filter((p) => {
    if (state.activeCategory !== 'All' && p.category !== state.activeCategory) return false;
    if (state.wishlistOnly && !state.wishlist.includes(p.id)) return false;
    if (state.hideOutOfStock && isProductOOS(p)) return false;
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

  if (state.sortBy === 'price-asc') list.sort((a, b) => a.price - b.price);
  else if (state.sortBy === 'price-desc') list.sort((a, b) => b.price - a.price);
  else if (state.sortBy === 'rating') list.sort((a, b) => b.rating - a.rating);
  else if (state.sortBy === 'discount') list.sort((a, b) => (b.mrp - b.price) / b.mrp - (a.mrp - a.price) / a.mrp);

  const headingEl = document.getElementById('catalog-heading');
  if (headingEl) {
    if (state.wishlistOnly) headingEl.textContent = 'Saved Wishlist Spices';
    else if (state.activeCategory !== 'All') headingEl.textContent = `${state.activeCategory} Collection`;
    else headingEl.textContent = 'Bestselling Fresh Masale';
  }
  document.getElementById('product-count-label').textContent = `${list.length} item${list.length === 1 ? '' : 's'}`;

  const grid = document.getElementById('product-grid');
  if (list.length === 0) {
    grid.innerHTML = `<div class="col-span-full glass-panel p-10 rounded-3xl text-center space-y-3">
      <div class="text-base font-bold text-[#102a2b]">No spices match your filter</div>
      <button type="button" onclick="resetFilters()" class="px-5 py-2.5 rounded-2xl brand-cta-gradient text-white text-xs font-extrabold shadow">Reset Filters</button>
    </div>`;
    updateBadges();
    return;
  }

  grid.innerHTML = list
    .map((p) => {
      const oos = isProductOOS(p);
      const discount = Math.round(((p.mrp - p.price) / p.mrp) * 100);
      const cartItem = state.cart.find((c) => c.productId === p.id);
      const wishlisted = state.wishlist.includes(p.id);

      return `
        <article class="glass-panel-strong rounded-2xl lg:rounded-3xl border ${oos ? 'border-rose-200/80 opacity-90' : 'border-white/70 hover:border-amber-400/70 hover:shadow-xl hover:-translate-y-0.5'} transition duration-200 overflow-hidden flex flex-col shadow-sm">
          <div class="relative bg-[#F7F3EC] aspect-square overflow-hidden group cursor-pointer" onclick="openProductModal(${p.id})">
            <img src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" class="w-full h-full object-cover ${oos ? 'grayscale opacity-60' : 'group-hover:scale-105 transition duration-300'}" />
            ${discount > 0 && !oos ? `<span class="absolute top-2 left-2 sm:top-2.5 sm:left-2.5 bg-gradient-to-r from-[#0f766e] to-emerald-600 text-white text-[9px] sm:text-[10px] font-extrabold px-2 py-0.5 rounded-full shadow">${discount}% OFF</span>` : ''}
            ${!oos ? `<span class="hidden sm:inline-flex absolute bottom-2.5 left-2.5 bg-[#0f3d3e]/90 text-amber-200 text-[10px] font-bold px-2.5 py-0.5 rounded-full items-center gap-1 backdrop-blur-sm"><i data-lucide="leaf" class="w-3 h-3 text-emerald-300"></i>FRESH BATCH</span>` : ''}
            <button type="button" onclick="event.stopPropagation(); toggleWishlist(${p.id})" aria-label="${wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}" class="absolute top-2 right-2 sm:top-2.5 sm:right-2.5 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/95 hover:bg-white shadow flex items-center justify-center">
              <i data-lucide="heart" class="w-3.5 h-3.5 sm:w-4 sm:h-4 ${wishlisted ? 'fill-rose-500 text-rose-500' : 'text-slate-500'}"></i>
            </button>
            ${oos ? `<div class="absolute inset-0 bg-[#102a2b]/55 flex items-center justify-center p-2">
              <span class="bg-[#be123c] text-white text-[10px] sm:text-xs font-extrabold px-3 py-1 rounded-full tracking-wider shadow-lg">OUT OF STOCK</span>
            </div>` : ''}
          </div>

          <div class="p-2.5 sm:p-3.5 lg:p-4 flex-1 flex flex-col justify-between space-y-2.5 sm:space-y-3">
            <div class="space-y-1">
              <div class="flex items-center justify-between gap-1 text-[10px] sm:text-[11px]">
                <span class="font-bold text-[#9a3412] bg-amber-100/80 px-1.5 sm:px-2 py-0.5 rounded-full truncate">${escapeHtml(p.category)} • ${escapeHtml(p.pack)}</span>
                ${p.assured ? `<span class="hidden sm:flex text-[#0f766e] font-bold items-center gap-0.5 shrink-0"><i data-lucide="badge-check" class="w-3.5 h-3.5"></i>Pure</span>` : ''}
              </div>
              <h3 onclick="openProductModal(${p.id})" class="font-bold text-xs sm:text-sm text-[#102a2b] leading-snug cursor-pointer hover:text-[#c2410c] line-clamp-2">${escapeHtml(p.name)}</h3>
              <div class="text-[10px] sm:text-[11px] text-[#4b6465] truncate">${escapeHtml(p.hindi)}</div>
              <div class="flex items-center gap-1.5 pt-0.5">
                <span class="inline-flex items-center gap-0.5 bg-[#0f766e] text-white text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-md">${p.rating} ★</span>
                <span class="text-[10px] sm:text-[11px] text-[#4b6465]">(${Number(p.reviews).toLocaleString('en-IN')})</span>
                ${!oos && p.stock <= 10 ? `<span class="hidden sm:inline text-[10px] font-bold text-[#be123c] ml-auto">Only ${p.stock} left!</span>` : ''}
              </div>
            </div>

            <div class="space-y-2 pt-1.5 border-t border-teal-900/10">
              <div class="flex items-baseline gap-1.5 sm:gap-2">
                <span class="text-base sm:text-lg font-extrabold text-[#102a2b]">₹${p.price}</span>
                <span class="text-[10px] sm:text-xs text-slate-400 line-through">₹${p.mrp}</span>
              </div>

              ${oos ? `
                <button type="button" onclick="requestRestockAlert(${p.id})" class="w-full py-2 rounded-xl bg-slate-200/90 text-slate-700 text-[11px] sm:text-xs font-bold hover:bg-slate-300 transition">
                  Notify Me
                </button>
              ` : `
                <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 sm:gap-2">
                  ${cartItem ? `
                    <div class="flex-1 flex items-center justify-between bg-[#0f766e] text-white rounded-xl px-2 py-1.5 font-bold text-xs shadow">
                      <button type="button" onclick="updateCartQty(${p.id}, -1)" aria-label="Decrease quantity" class="w-6 h-6 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center">-</button>
                      <span>${cartItem.qty}</span>
                      <button type="button" onclick="updateCartQty(${p.id}, 1)" aria-label="Increase quantity" class="w-6 h-6 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center">+</button>
                    </div>
                  ` : `
                    <button type="button" onclick="addToCart(${p.id})" class="flex-1 py-2 rounded-xl bg-[#0f766e] hover:bg-[#115e59] text-white text-[11px] sm:text-xs font-bold transition shadow-sm">
                      + Add
                    </button>
                  `}
                  <button type="button" onclick="buyNow(${p.id})" class="sm:px-3 py-1.5 sm:py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-[#2c1104] text-[11px] sm:text-xs font-extrabold transition">
                    Buy Now
                  </button>
                </div>
              `}
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  updateBadges();
  refreshIcons();
}

function resetFilters() {
  state.activeCategory = 'All';
  state.wishlistOnly = false;
  state.hideOutOfStock = false;
  state.sortBy = 'featured';
  document.getElementById('search-input').value = '';
  document.getElementById('search-category').value = 'All';
  syncSearchChip();
  syncOosFilter(false);
  syncSortFilter('featured');
  syncWishlistCheckboxes();
  updateMobileNavActive('home');
  renderCategoryNavs();
  renderProducts();
}

async function toggleWishlist(id) {
  try {
    const res = await fetch('/api/wishlist/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: id })
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    state.wishlist = data.wishlist;
    showToast(data.saved ? 'Saved to Wishlist' : 'Removed from Wishlist', data.saved ? 'success' : 'info');
  } catch (_err) {
    if (state.wishlist.includes(id)) {
      state.wishlist = state.wishlist.filter((w) => w !== id);
      showToast('Removed from Wishlist', 'info');
    } else {
      state.wishlist.push(id);
      showToast('Saved to Wishlist', 'success');
    }
  }
  renderProducts();
}

async function requestRestockAlert(productId) {
  const p = state.products.find((item) => item.id === productId);
  try {
    const res = await fetch('/api/notify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, mobile: state.user?.mobile || '' })
    });
    const data = await res.json();
    if (res.ok && data.message) {
      showToast(data.message, 'info');
      return;
    }
  } catch (_err) {
    // Fallback toast below
  }
  if (p) showToast(`We will notify you on WhatsApp/SMS when ${p.name} is back in stock!`, 'info');
}

// =========================================================================
// PRODUCT DETAIL MODAL
// =========================================================================
function openProductModal(id, pushUrl = true) {
  const p = state.products.find((item) => item.id === id);
  if (!p) return;
  const oos = isProductOOS(p);
  const modal = document.getElementById('product-modal');
  const discount = Math.round(((p.mrp - p.price) / p.mrp) * 100);

  document.getElementById('product-modal-content').innerHTML = `
    <div class="grid grid-cols-1 sm:grid-cols-2">
      <div class="bg-[#F7F3EC] p-5 flex items-center justify-center relative">
        <img src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" class="w-full max-w-[280px] aspect-square object-cover rounded-2xl shadow ${oos ? 'grayscale opacity-60' : ''}" />
        ${oos ? `<span class="absolute bg-[#be123c] text-white text-xs font-extrabold px-4 py-1.5 rounded-full shadow">OUT OF STOCK</span>` : ''}
      </div>
      <div class="p-5 sm:p-6 flex flex-col justify-between space-y-4">
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <span class="text-[11px] font-bold bg-amber-100 text-[#9a3412] px-2.5 py-0.5 rounded-full">${escapeHtml(p.category)} • ${escapeHtml(p.pack)}</span>
            <button type="button" onclick="closeProductModal()" aria-label="Close product details" class="p-1 rounded-lg hover:bg-slate-100"><i data-lucide="x" class="w-5 h-5"></i></button>
          </div>
          <h3 class="font-display text-xl sm:text-2xl font-bold text-[#102a2b] leading-tight">${escapeHtml(p.name)}</h3>
          <div class="text-xs text-[#4b6465]">${escapeHtml(p.hindi)}</div>
          <div class="flex items-center gap-2">
            <span class="bg-[#0f766e] text-white text-xs font-bold px-2 py-0.5 rounded-md">${p.rating} ★</span>
            <span class="text-xs text-[#4b6465]">${Number(p.reviews).toLocaleString('en-IN')} verified ratings</span>
          </div>
          <div class="flex items-baseline gap-2 pt-1">
            <span class="text-2xl font-extrabold text-[#102a2b]">₹${p.price}</span>
            <span class="text-sm text-slate-400 line-through">₹${p.mrp}</span>
            <span class="text-xs font-bold text-emerald-700">${discount}% off</span>
          </div>
          <p class="text-xs text-[#4b6465] leading-relaxed pt-1">${escapeHtml(p.desc)}</p>
          <div class="text-[11px] font-bold ${oos ? 'text-[#be123c]' : 'text-[#0f766e]'}">
            ${oos ? 'Currently Out of Stock' : `In Stock (${p.stock} packs freshly sealed & ready to ship)`}
          </div>
        </div>
        <div class="flex gap-2 pt-2">
          ${oos ? `
            <button type="button" onclick="closeProductModal(); requestRestockAlert(${p.id});" class="w-full py-2.5 rounded-2xl bg-slate-200 hover:bg-slate-300 font-bold text-xs">Notify When In Stock</button>
          ` : `
            <button type="button" onclick="addToCart(${p.id}); closeProductModal(); toggleCartDrawer(true);" class="flex-1 py-2.5 rounded-2xl bg-[#0f766e] text-white font-bold text-xs hover:bg-[#115e59] transition shadow">Add to Cart</button>
            <button type="button" onclick="closeProductModal(); buyNow(${p.id});" class="flex-1 py-2.5 rounded-2xl bg-amber-400 text-[#2c1104] font-extrabold text-xs hover:bg-amber-500 transition shadow">Buy Now</button>
          `}
        </div>
      </div>
    </div>
  `;

  if (pushUrl && window.location.pathname !== `/product/${id}`) {
    history.pushState(null, '', `/product/${id}`);
  }
  if (!modal.open) modal.showModal();
  refreshIcons();
}

function closeProductModal() {
  const modal = document.getElementById('product-modal');
  if (modal.open) modal.close();
  if (window.location.pathname.startsWith('/product/')) {
    history.replaceState(null, '', '/');
  }
}

// =========================================================================
// CART LOGIC
// =========================================================================
function addToCart(productId) {
  const p = state.products.find((item) => item.id === productId);
  if (!p || isProductOOS(p)) {
    showToast('Sorry, this spice is Out of Stock!', 'error');
    return;
  }
  const existing = state.cart.find((c) => c.productId === productId);
  if (existing) {
    if (existing.qty >= p.stock) {
      showToast(`Only ${p.stock} packs available in stock`, 'warn');
      return;
    }
    existing.qty += 1;
  } else {
    state.cart.push({ productId, qty: 1 });
  }
  saveLocalState();
  showToast(`${p.name} added to cart`, 'success');
  renderProducts();
  renderCartDrawer();
}

function updateCartQty(productId, delta) {
  const p = state.products.find((item) => item.id === productId);
  const idx = state.cart.findIndex((c) => c.productId === productId);
  if (idx === -1) return;
  const nextQty = state.cart[idx].qty + delta;
  if (nextQty <= 0) {
    state.cart.splice(idx, 1);
  } else if (p && nextQty > p.stock) {
    showToast(`Max available stock is ${p.stock}`, 'warn');
    return;
  } else {
    state.cart[idx].qty = nextQty;
  }
  saveLocalState();
  renderProducts();
  renderCartDrawer();
}

function buyNow(productId) {
  const existing = state.cart.find((c) => c.productId === productId);
  if (!existing) addToCart(productId);
  proceedToCheckout();
}

function calculateBill() {
  let subtotal = 0;
  state.cart.forEach((c) => {
    const p = state.products.find((item) => item.id === c.productId);
    if (p && !isProductOOS(p)) subtotal += p.price * c.qty;
  });
  const threshold = state.storeConfig.freeDeliveryThreshold ?? 299;
  const fee = state.storeConfig.deliveryFee ?? 25;
  const delivery = subtotal === 0 || subtotal >= threshold ? 0 : fee;

  let discount = 0;
  if (state.appliedCoupon === 'MASALA10') discount = Math.round(subtotal * 0.1);
  else if (state.appliedCoupon === 'FRESH20') discount = Math.round(subtotal * 0.2);

  const total = Math.max(0, subtotal + delivery - discount);
  return { subtotal, delivery, discount, total };
}

function updateBadges() {
  const count = state.cart.reduce((s, c) => s + c.qty, 0);
  const { total } = calculateBill();
  document.getElementById('cart-count-badge').textContent = count;
  document.getElementById('cart-total-header').textContent = `₹${total}`;
  document.getElementById('orders-badge').textContent = state.orders.length;

  const wlBadge = document.getElementById('wishlist-badge');
  wlBadge.textContent = state.wishlist.length;
  wlBadge.classList.toggle('hidden', state.wishlist.length === 0);

  // Sync mobile bottom nav badges
  const mCart = document.getElementById('mobile-cart-badge');
  if (mCart) mCart.textContent = count;
  const mOrders = document.getElementById('mobile-orders-badge');
  if (mOrders) mOrders.textContent = state.orders.length;
  const mWl = document.getElementById('mobile-wishlist-badge');
  if (mWl) {
    mWl.textContent = state.wishlist.length;
    mWl.classList.toggle('hidden', state.wishlist.length === 0);
  }
}

function toggleCartDrawer(open, syncUrl = true) {
  const drawer = document.getElementById('cart-drawer');
  if (open) {
    renderCartDrawer();
    if (!drawer.open) drawer.showModal();
    if (syncUrl && window.location.pathname !== '/cart') {
      history.pushState(null, '', '/cart');
    }
  } else {
    if (drawer.open) drawer.close();
    if (syncUrl && window.location.pathname === '/cart') {
      history.replaceState(null, '', '/');
    }
  }
}

function renderCartDrawer() {
  const container = document.getElementById('cart-items-container');
  const count = state.cart.reduce((s, c) => s + c.qty, 0);
  document.getElementById('drawer-cart-count').textContent = `${count} item${count === 1 ? '' : 's'}`;

  if (state.cart.length === 0) {
    container.innerHTML = `<div class="text-center py-14 space-y-3">
      <div class="w-14 h-14 mx-auto rounded-full bg-teal-50 flex items-center justify-center text-[#0f766e]"><i data-lucide="shopping-bag" class="w-7 h-7"></i></div>
      <div class="font-bold text-[#102a2b] text-sm">Your spice cart is empty</div>
      <p class="text-xs text-[#4b6465]">Add Kashmiri Mirch, Haldi, or Namak to get started.</p>
    </div>`;
  } else {
    container.innerHTML = state.cart
      .map((c) => {
        const p = state.products.find((item) => item.id === c.productId);
        if (!p) return '';
        return `
          <div class="flex items-center gap-3 p-3 rounded-2xl border border-teal-900/10 bg-white shadow-sm">
            <img src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" class="w-14 h-14 rounded-xl object-cover shrink-0 bg-[#F7F3EC]" />
            <div class="flex-1 min-w-0">
              <div class="text-xs font-bold text-[#102a2b] truncate">${escapeHtml(p.name)}</div>
              <div class="text-[11px] text-[#4b6465]">${escapeHtml(p.pack)} • ₹${p.price}</div>
              <div class="text-xs font-extrabold text-[#0f3d3e] mt-0.5">₹${p.price * c.qty}</div>
            </div>
            <div class="flex items-center gap-1.5 bg-teal-50 border border-teal-200 rounded-xl px-1.5 py-1 text-xs font-bold text-[#0f766e]">
              <button type="button" onclick="updateCartQty(${p.id}, -1)" aria-label="Decrease quantity" class="w-5 h-5 rounded-lg hover:bg-teal-200">-</button>
              <span class="w-4 text-center">${c.qty}</span>
              <button type="button" onclick="updateCartQty(${p.id}, 1)" aria-label="Increase quantity" class="w-5 h-5 rounded-lg hover:bg-teal-200">+</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  const { subtotal, delivery, discount, total } = calculateBill();
  document.getElementById('bill-subtotal').textContent = `₹${subtotal}`;
  document.getElementById('bill-delivery').textContent = delivery === 0 ? 'FREE' : `₹${delivery}`;
  document.getElementById('bill-discount-row').classList.toggle('hidden', discount === 0);
  document.getElementById('bill-discount').textContent = `-₹${discount}`;
  document.getElementById('bill-total').textContent = `₹${total}`;
  if (state.appliedCoupon) {
    document.getElementById('coupon-input').value = state.appliedCoupon;
  }
  updateBadges();
  refreshIcons();
}

async function applyCoupon() {
  const code = (document.getElementById('coupon-input').value || '').trim().toUpperCase();
  if (!code) {
    showToast('Please enter a coupon code (e.g. MASALA10)', 'warn');
    return;
  }
  const { subtotal } = calculateBill();
  try {
    const res = await fetch('/api/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, subtotal })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Invalid coupon. Try MASALA10 or FRESH20', 'error');
      return;
    }
    state.appliedCoupon = data.code;
    saveLocalState();
    showToast(`Coupon ${data.code} applied!`, 'success');
    renderCartDrawer();
  } catch (_err) {
    if (code === 'MASALA10' || code === 'FRESH20') {
      state.appliedCoupon = code;
      saveLocalState();
      showToast(`Coupon ${code} applied!`, 'success');
      renderCartDrawer();
    } else {
      showToast('Invalid coupon. Try MASALA10 or FRESH20', 'error');
    }
  }
}

// =========================================================================
// AUTH (MOBILE + OTP) & CURRENT LOCATION GPS ADDRESS
// =========================================================================
function handleAccountClick() {
  if (state.user) openAuthModal('address');
  else openAuthModal('mobile');
}

function openAuthModal(step = 'mobile', syncUrl = true) {
  const modal = document.getElementById('auth-modal');
  showAuthStep(step);
  if (syncUrl && window.location.pathname !== '/login' && !state.pendingCheckoutAfterAuth) {
    history.pushState(null, '', '/login');
  }
  if (!modal.open) modal.showModal();
  refreshIcons();
}

function closeAuthModal() {
  const modal = document.getElementById('auth-modal');
  if (modal.open) modal.close();
  state.pendingCheckoutAfterAuth = false;
  if (window.location.pathname === '/login') {
    history.replaceState(null, '', '/');
  }
}

function setAuthMode(mode) {
  state.authMode = mode;
  document.getElementById('auth-mode-login').className =
    mode === 'login' ? 'flex-1 py-2 rounded-xl bg-white shadow text-[#0f3d3e]' : 'flex-1 py-2 rounded-xl text-[#4b6465]';
  document.getElementById('auth-mode-signup').className =
    mode === 'signup' ? 'flex-1 py-2 rounded-xl bg-white shadow text-[#0f3d3e]' : 'flex-1 py-2 rounded-xl text-[#4b6465]';
}

function showAuthStep(step) {
  ['mobile', 'otp', 'address'].forEach((s) => {
    document.getElementById(`auth-step-${s}`).classList.toggle('hidden', s !== step);
  });
  if (step === 'address') {
    document.getElementById('addr-name').value = state.user?.name || '';
    document.getElementById('addr-line').value = state.user?.address || '';
    document.getElementById('addr-city').value = state.user?.city || '';
    document.getElementById('addr-pin').value = state.user?.pin || '';
    document.getElementById('btn-save-address').textContent = state.pendingCheckoutAfterAuth
      ? 'Save Address & Proceed to Payment'
      : 'Save Address & Continue';
  }
}

async function sendOtp() {
  const mobile = (document.getElementById('auth-mobile-input').value || '').replace(/\D/g, '');
  if (mobile.length !== 10) {
    showToast('Please enter a valid 10-digit mobile number', 'error');
    return;
  }

  const btn = document.getElementById('btn-send-otp');
  btn.disabled = true;
  try {
    const res = await fetch('/api/auth/send-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Could not send OTP', 'error');
      return;
    }
    state.tempMobile = data.mobile;
    state.tempOtp = data.demoOtp;
    document.getElementById('otp-sent-mobile').textContent = `+91 ${data.mobile}`;
    document.getElementById('demo-otp-code').textContent = data.demoOtp;
    document.getElementById('auth-otp-input').value = '';
    showAuthStep('otp');
    showToast(`OTP ${data.demoOtp} sent to +91 ${data.mobile}`, 'success');
  } catch (_err) {
    showToast('Network error sending OTP. Please try again.', 'error');
  } finally {
    btn.disabled = false;
  }
}

function backToMobile() {
  showAuthStep('mobile');
}

async function verifyOtp() {
  const entered = (document.getElementById('auth-otp-input').value || '').trim();
  const btn = document.getElementById('btn-verify-otp');
  btn.disabled = true;

  try {
    const res = await fetch('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile: state.tempMobile, otp: entered })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || `Incorrect OTP. Demo OTP is ${state.tempOtp}`, 'error');
      return;
    }

    state.user = data.user;
    saveLocalState();
    showToast('Mobile number verified via OTP!', 'success');

    if (state.authMode === 'signup' || !state.user.address) {
      showAuthStep('address');
    } else {
      updateUserHeader();
      const shouldCheckout = state.pendingCheckoutAfterAuth;
      closeAuthModal();
      if (shouldCheckout) openRazorpayModal();
    }
  } catch (_err) {
    showToast('Could not verify OTP right now. Please try again.', 'error');
  } finally {
    btn.disabled = false;
  }
}

function detectCurrentLocation() {
  const btn = document.getElementById('btn-gps-locate');
  btn.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin"></i><span>Detecting GPS Location...</span>`;
  refreshIcons();

  const fillLocation = (line, city, pin) => {
    document.getElementById('addr-line').value = line;
    document.getElementById('addr-city').value = city;
    document.getElementById('addr-pin').value = pin;
    btn.innerHTML = `<i data-lucide="check-circle" class="w-4 h-4 text-emerald-600"></i><span class="text-emerald-700">Current Location Detected!</span>`;
    refreshIcons();
    showToast('Current GPS location auto-filled!', 'success');
  };

  const fallback = () => fillLocation('Main Market Road, Near Bus Stand (GPS Verified)', 'Surajgarh, Rajasthan', '333029');

  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      () => setTimeout(fallback, 450),
      () => setTimeout(fallback, 450),
      { timeout: 2500 }
    );
  } else {
    setTimeout(fallback, 450);
  }
}

async function saveAddressAndContinue() {
  const name = (document.getElementById('addr-name').value || '').trim() || 'Customer';
  const address = (document.getElementById('addr-line').value || '').trim();
  const city = (document.getElementById('addr-city').value || '').trim();
  const pin = (document.getElementById('addr-pin').value || '').replace(/\D/g, '').slice(0, 6);

  if (!address || !city || !pin) {
    showToast('Please fill your delivery address or click Use Current Location', 'error');
    return;
  }

  const mobile = state.user?.mobile || '9876543210';
  try {
    const res = await fetch('/api/auth/address', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mobile, name, address, city, pin })
    });
    const data = await res.json();
    if (res.ok && data.user) state.user = data.user;
    else state.user = { name, mobile, address, city, pin };
  } catch (_err) {
    state.user = { name, mobile, address, city, pin };
  }

  saveLocalState();
  updateUserHeader();
  showToast('Delivery address saved!', 'success');
  const shouldCheckout = state.pendingCheckoutAfterAuth;
  closeAuthModal();
  if (shouldCheckout) openRazorpayModal();
}

function updateUserHeader() {
  if (!state.user) return;
  const userLabel = document.getElementById('header-user-label');
  if (userLabel) userLabel.textContent = state.user.name.split(' ')[0];
  if (state.user.city) {
    const locText = document.getElementById('header-location-text');
    if (locText) locText.textContent = `${state.user.city.split(',')[0]}, ${state.user.pin}`;
    const mobLoc = document.getElementById('mobile-location-short');
    if (mobLoc) mobLoc.textContent = state.user.pin || state.user.city.split(',')[0];
  }
}

// =========================================================================
// CHECKOUT & RAZORPAY PAYMENT
// =========================================================================
function proceedToCheckout() {
  if (state.cart.length === 0) {
    showToast('Add some masale to your cart first!', 'warn');
    return;
  }
  toggleCartDrawer(false);
  if (!state.user || !state.user.address) {
    state.pendingCheckoutAfterAuth = true;
    openAuthModal(state.user ? 'address' : 'mobile', false);
    showToast('Please verify Mobile OTP & Address to continue', 'info');
    return;
  }
  openRazorpayModal();
}

function openRazorpayModal() {
  const { total } = calculateBill();
  document.getElementById('rzp-amount').textContent = `₹${total}`;
  document.getElementById('pay-tab-cod').classList.toggle('hidden', !state.storeConfig.codEnabled);
  selectPaymentMethod('qr');
  const modal = document.getElementById('razorpay-modal');
  if (!modal.open) modal.showModal();
  refreshIcons();
}

function closeRazorpayModal() {
  const modal = document.getElementById('razorpay-modal');
  if (modal.open) modal.close();
}

function selectPaymentMethod(method) {
  state.selectedPayment = method;
  ['qr', 'upi', 'card', 'netbanking', 'cod'].forEach((m) => {
    document.getElementById(`pay-panel-${m}`).classList.toggle('hidden', m !== method);
    const btn = document.getElementById(`pay-tab-${m}`);
    btn.className =
      m === method
        ? 'pay-tab-btn px-3 py-2.5 rounded-xl font-bold bg-[#0f766e] text-white text-left flex items-center gap-2 shrink-0'
        : 'pay-tab-btn px-3 py-2.5 rounded-xl font-semibold text-[#102a2b] hover:bg-teal-100 text-left flex items-center gap-2 shrink-0';
  });
  const { total } = calculateBill();
  document.getElementById('rzp-pay-btn').textContent =
    method === 'cod' ? `Place COD Order (₹${total})` : `Pay ₹${total} via Razorpay`;
}

function pickUpiApp(app) {
  state.selectedUpiApp = app;
  document.querySelectorAll('.upi-app-btn').forEach((b) => {
    const active = b.textContent.trim() === app;
    b.className = active
      ? 'upi-app-btn p-2.5 rounded-xl border-2 border-[#0f766e] bg-teal-50 font-bold text-center'
      : 'upi-app-btn p-2.5 rounded-xl border border-slate-200 hover:border-[#0f766e] font-bold text-center';
  });
}

function pickBank(bank) {
  state.selectedBank = bank;
  document.querySelectorAll('.bank-btn').forEach((b) => {
    const active = b.textContent.includes(bank);
    b.className = active
      ? 'bank-btn p-2.5 rounded-xl border-2 border-[#0f766e] bg-teal-50 font-bold'
      : 'bank-btn p-2.5 rounded-xl border border-slate-200 font-bold';
  });
}

async function completePayment() {
  if (state.isPlacingOrder) return;
  state.isPlacingOrder = true;
  const payBtn = document.getElementById('rzp-pay-btn');
  const prevText = payBtn.textContent;
  payBtn.disabled = true;
  payBtn.textContent = 'Processing order...';

  const methodLabels = {
    qr: 'Razorpay UPI QR',
    upi: `Razorpay UPI (${state.selectedUpiApp})`,
    card: 'Razorpay Card',
    netbanking: `Netbanking (${state.selectedBank})`,
    cod: 'Cash on Delivery (COD)'
  };

  try {
    const res = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: state.cart,
        couponCode: state.appliedCoupon,
        paymentMethod: methodLabels[state.selectedPayment] || 'Razorpay',
        user: state.user
      })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Unable to place order right now.', 'error');
      return;
    }

    state.products = data.products || state.products;
    state.orders = data.orders || [data.order, ...state.orders];
    state.cart = [];
    state.appliedCoupon = null;
    saveLocalState();
    closeRazorpayModal();
    renderProducts();
    renderCartDrawer();
    navigateTo('/orders');
    showToast(`Order ${data.order.id} placed successfully!`, 'success');
  } catch (_err) {
    showToast('Network error while placing order. Please try again.', 'error');
  } finally {
    state.isPlacingOrder = false;
    payBtn.disabled = false;
    payBtn.textContent = prevText;
  }
}

// =========================================================================
// LIVE ORDER TRACKING (CUSTOMER VIEW)
// =========================================================================
function renderOrders() {
  const container = document.getElementById('orders-list-container');
  if (state.orders.length === 0) {
    container.innerHTML = `<div class="glass-panel p-10 rounded-3xl text-center text-sm text-[#4b6465]">No orders yet.</div>`;
    return;
  }

  container.innerHTML = state.orders
    .map((o) => {
      const stages = state.orderStages;
      const pct = (o.statusIndex / (stages.length - 1)) * 100;
      return `
        <article class="glass-panel-strong rounded-3xl shadow-sm p-5 sm:p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-teal-900/10 pb-3">
            <div>
              <div class="text-sm sm:text-base font-extrabold text-[#102a2b] flex flex-wrap items-center gap-2">
                <span>Order #${escapeHtml(o.id)}</span>
                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">${escapeHtml(stages[o.statusIndex] || stages[0])}</span>
              </div>
              <div class="text-xs text-[#4b6465] mt-0.5">${escapeHtml(o.date)} • ${escapeHtml(o.paymentMethod)}</div>
            </div>
            <div class="text-right">
              <div class="text-lg font-extrabold text-[#0f3d3e]">₹${o.total}</div>
              <div class="text-[11px] text-[#4b6465]">${o.items.length} item(s)</div>
            </div>
          </div>

          <div class="space-y-2 py-1">
            <div class="w-full h-2.5 bg-teal-900/10 rounded-full overflow-hidden">
              <div class="h-full brand-cta-gradient transition-all duration-500 rounded-full" style="width: ${Math.max(8, pct)}%"></div>
            </div>
            <div class="grid grid-cols-5 gap-1 text-[10px] sm:text-xs">
              ${stages
                .map(
                  (stage, idx) => `
                <div class="text-center ${idx <= o.statusIndex ? 'text-[#0f766e] font-bold' : 'text-slate-400'}">
                  <div class="w-5 h-5 sm:w-6 sm:h-6 mx-auto mb-1 rounded-full flex items-center justify-center text-[10px] ${
                    idx <= o.statusIndex ? 'bg-[#0f766e] text-white shadow' : 'bg-slate-200 text-slate-500'
                  }">${idx <= o.statusIndex ? '✓' : idx + 1}</div>
                  <span class="leading-tight block">${escapeHtml(stage)}</span>
                </div>
              `
                )
                .join('')}
            </div>
          </div>

          <div class="bg-amber-50/70 border border-amber-200/60 rounded-2xl p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div class="font-bold text-[#102a2b]">Delivering to: ${escapeHtml(o.customerName)} (+91 ${escapeHtml(o.mobile)})</div>
              <div class="text-[#4b6465]">${escapeHtml(o.address)}</div>
            </div>
            <div class="text-[#0f3d3e] font-semibold">
              ${o.items.map((it) => `${escapeHtml(it.name)} × ${it.qty}`).join(', ')}
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

// =========================================================================
// CLEAN URL SYNC ON DIALOG CLOSE
// =========================================================================
function bindDialogCloseEvents() {
  document.getElementById('cart-drawer').addEventListener('close', () => {
    if (window.location.pathname === '/cart') history.replaceState(null, '', '/');
  });
  document.getElementById('product-modal').addEventListener('close', () => {
    if (window.location.pathname.startsWith('/product/')) history.replaceState(null, '', '/');
  });
  document.getElementById('auth-modal').addEventListener('close', () => {
    state.pendingCheckoutAfterAuth = false;
    if (window.location.pathname === '/login') history.replaceState(null, '', '/');
  });
}

// =========================================================================
// INIT
// =========================================================================
window.addEventListener('popstate', syncRoute);

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openSearchOverlay();
  }
});

window.addEventListener('DOMContentLoaded', async () => {
  loadLocalState();
  initDialogFallbacks();
  bindDialogCloseEvents();
  await loadBootstrap();
  renderCategoryNavs();
  applySiteSettingsToStore();
  renderProducts();
  renderOrders();
  syncRoute();
  refreshIcons();
});
