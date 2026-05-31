const { SEED_PRODUCTS } = require('./data/rules');

App({
  globalData: {
    quoteDraft: null,
  },

  onLaunch() {
    const initialized = wx.getStorageSync('productsInitialized');
    const products = wx.getStorageSync('products');
    if (!initialized || !products) {
      wx.setStorageSync('products', SEED_PRODUCTS);
      wx.setStorageSync('productsInitialized', true);
    }

    const quoteSheet = wx.getStorageSync('quoteSheet');
    if (!quoteSheet) {
      wx.setStorageSync('quoteSheet', {
        quoteNo: this.createQuoteNo(),
        customerName: '',
        contactName: '',
        phone: '',
        lines: [],
        updatedAt: Date.now(),
      });
    }
  },

  createQuoteNo() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const h = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    return `BJ-${y}${m}${d}-${h}${min}`;
  },
});
