const { SEED_PRODUCTS } = require('../data/rules');
const { createQuoteLine, round } = require('../utils/pricing');

function getProducts() {
  const initialized = wx.getStorageSync('productsInitialized');
  const products = wx.getStorageSync('products');
  if (!initialized || !products) {
    return SEED_PRODUCTS;
  }
  return products;
}

function saveProducts(products) {
  wx.setStorageSync('products', products || []);
  wx.setStorageSync('productsInitialized', true);
}

function createQuoteNo() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const h = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `BJ-${y}${m}${d}-${h}${min}`;
}

function getQuoteSheet() {
  return wx.getStorageSync('quoteSheet') || {
    quoteNo: createQuoteNo(),
    customerName: '',
    contactName: '',
    phone: '',
    lines: [],
    updatedAt: Date.now(),
  };
}

function saveQuoteSheet(sheet) {
  wx.setStorageSync('quoteSheet', {
    ...sheet,
    updatedAt: Date.now(),
  });
}

function addProductToSheet(product, source) {
  const sheet = getQuoteSheet();
  const line = createQuoteLine(product, source);
  saveQuoteSheet({
    ...sheet,
    lines: [line, ...(sheet.lines || [])],
  });
  return line;
}

function removeLine(lineId) {
  const sheet = getQuoteSheet();
  saveQuoteSheet({
    ...sheet,
    lines: (sheet.lines || []).filter((line) => line.id !== lineId),
  });
}

function clearSheet() {
  saveQuoteSheet({
    quoteNo: createQuoteNo(),
    customerName: '',
    contactName: '',
    phone: '',
    lines: [],
  });
}

function summarizeSheet(sheet) {
  const lines = sheet.lines || [];
  const totalUntaxed = lines.reduce((sum, line) => {
    const qty = Number(line.quantity || 1);
    return sum + line.quote.totals.unitPriceUntaxed * qty;
  }, 0);
  const totalTaxed = lines.reduce((sum, line) => {
    const qty = Number(line.quantity || 1);
    return sum + line.quote.totals.unitPriceTaxed * qty;
  }, 0);

  return {
    lineCount: lines.length,
    totalUntaxed: round(totalUntaxed, 4),
    totalTaxed: round(totalTaxed, 4),
  };
}

function getEnterpriseProfile() {
  return wx.getStorageSync('enterpriseProfile') || {
    companyName: '乐清市柏宜电气有限公司',
    contactName: '',
    phone: '',
    role: '销售',
  };
}

function saveEnterpriseProfile(profile) {
  wx.setStorageSync('enterpriseProfile', profile || {});
}

module.exports = {
  getProducts,
  saveProducts,
  getQuoteSheet,
  saveQuoteSheet,
  addProductToSheet,
  removeLine,
  clearSheet,
  summarizeSheet,
  getEnterpriseProfile,
  saveEnterpriseProfile,
};
