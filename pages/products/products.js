const { getProducts, saveProducts, addProductToSheet } = require('../../services/storage');
const { calculateQuote, money } = require('../../utils/pricing');

Page({
  data: {
    query: '',
    products: [],
    filtered: [],
    materialFilters: ['全部', 'PC', 'ABS', 'PP', 'PBT', 'POM'],
    tonnageFilters: ['全部', '90', '120', '160', '200', '250', '320', '380', '420', '450'],
    cavityFilters: ['全部', '1', '2', '4', '8', '16', '24', '32', '48'].map((value) => ({
      value,
      label: value === '全部' ? value : `1出${value}`,
    })),
    filter: {
      material: '全部',
      tonnage: '全部',
      cavity: '全部',
    },
  },

  onShow() {
    const products = getProducts();
    this.setData({ products }, () => this.applyFilters());
  },

  onQueryInput(event) {
    this.setData({ query: event.detail.value }, () => this.applyFilters());
  },

  chooseMaterial(event) {
    this.setData({
      'filter.material': this.data.materialFilters[event.currentTarget.dataset.index],
    }, () => this.applyFilters());
  },

  chooseTonnage(event) {
    this.setData({
      'filter.tonnage': this.data.tonnageFilters[event.currentTarget.dataset.index],
    }, () => this.applyFilters());
  },

  chooseCavity(event) {
    this.setData({
      'filter.cavity': this.data.cavityFilters[event.currentTarget.dataset.index].value,
    }, () => this.applyFilters());
  },

  resetFilters() {
    this.setData({
      query: '',
      filter: {
        material: '全部',
        tonnage: '全部',
        cavity: '全部',
      },
    }, () => this.applyFilters());
  },

  addProduct() {
    getApp().globalData.quoteDraft = {};
    wx.switchTab({ url: '/pages/quote/quote' });
  },

  applyFilters() {
    const query = this.data.query.trim().toUpperCase();
    const { material, tonnage, cavity } = this.data.filter;
    const filtered = this.data.products
      .filter((product) => {
        const haystack = [
          product.name,
          product.sku,
          product.category,
          product.material,
          product.materialModel,
          product.color,
          ...(product.tags || []),
        ].join(' ').toUpperCase();
        const queryOk = !query || haystack.includes(query);
        const materialOk = material === '全部' || haystack.includes(material);
        const tonnageOk = tonnage === '全部' || Number(product.tonnage) === Number(tonnage);
        const cavityOk = cavity === '全部' || Number(product.cavity) === Number(cavity);
        return queryOk && materialOk && tonnageOk && cavityOk;
      })
      .map((product) => {
        const quote = calculateQuote(product);
        return {
          ...product,
          quotePriceText: money(quote.totals.unitPriceTaxed),
          cycleText: quote.cycle.cycleSeconds ? `${quote.cycle.cycleSeconds}s` : '待补',
          processFeeText: money(quote.processing.unitProcessingFee),
          materialFeeText: money(quote.material.unitMaterialCost),
        };
      });

    this.setData({ filtered });
  },

  addToSheet(event) {
    const product = this.findProduct(event.currentTarget.dataset.id);
    if (!product) return;
    addProductToSheet(product, 'product-library');
    wx.showToast({ title: '已加入清单', icon: 'success' });
  },

  quickQuote(event) {
    const product = this.findProduct(event.currentTarget.dataset.id);
    if (!product) return;
    getApp().globalData.quoteDraft = product;
    wx.switchTab({ url: '/pages/quote/quote' });
  },

  deleteProduct(event) {
    const product = this.findProduct(event.currentTarget.dataset.id);
    if (!product) return;

    wx.showModal({
      title: '删除产品',
      content: `确认删除“${product.name}”吗？`,
      confirmText: '删除',
      confirmColor: '#b91c1c',
      success: (res) => {
        if (!res.confirm) return;

        const products = this.data.products.filter((item) => item.id !== product.id);
        saveProducts(products);
        this.setData({ products }, () => this.applyFilters());
        wx.showToast({ title: '已删除', icon: 'success' });
      },
    });
  },

  findProduct(id) {
    return this.data.products.find((product) => product.id === id);
  },
});
