/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./public/**/*.html",
    "./public/**/*.js"
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Plus Jakarta Sans", "Inter", "sans-serif"],
        display: ["Fraunces", "Georgia", "serif"]
      },
      colors: {
        brand: {
          pine: "#0F3D3E",
          teal: "#115E59",
          emerald: "#0D9488",
          saffron: "#D97706",
          coral: "#C2410C",
          berry: "#881337"
        }
      }
    }
  },
  plugins: []
};
