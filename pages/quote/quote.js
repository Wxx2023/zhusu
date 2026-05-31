const { MACHINE_RATES, CAVITY_OPTIONS, DEFAULTS } = require('../../data/rules');
const { calculateQuote, money, percent } = require('../../utils/pricing');
const {
  addProductToSheet,
  getProducts,
  saveProducts,
} = require('../../services/storage');

function defaultForm() {
  return {
    productName: '',
    imageUrl: '',
    material: 'PC H2000R(R) CAR732B(白色)',
    materialModel: 'H2000R(R) CAR732B(白色)',
    weight: '2.2',
    gateWeight: '0',
    cavity: 2,
    materialPriceTax: '23000',
    tonnage: 120,
    cycleAdjustment: '0',
    secondaryFee: '0',
    packagingFee: '0',
    freightFee: '0',
    inspectionFee: String(DEFAULTS.inspectionFee),
    adminFee: String(DEFAULTS.adminFee),
    publicFee: String(DEFAULTS.publicFee),
    profitRate: String(DEFAULTS.profitRate),
  };
}

Page({
  data: {
    form: defaultForm(),
    cavityOptions: CAVITY_OPTIONS.map((item) => `1出${item}`),
    tonnageOptions: MACHINE_RATES.map((item) => `${item.tonnage}T`),
    cavityIndex: 1,
    tonnageIndex: 1,
    currentCavityText: '1出2',
    currentTonnageText: '120T',
    result: {},
  },

  onLoad() {
    this.recalculate();
  },

  onShow() {
    const draft = getApp().globalData.quoteDraft;
    if (draft) {
      this.setData({
        form: {
          ...defaultForm(),
          ...draft,
          productName: draft.name || draft.productName || '',
        },
      }, () => {
        getApp().globalData.quoteDraft = null;
        this.syncPickerIndexes();
        this.recalculate();
      });
    }
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({
      [`form.${field}`]: event.detail.value,
    }, () => this.recalculate());
  },

  onCavityChange(event) {
    const index = Number(event.detail.value);
    const label = this.data.cavityOptions[index];
    const cavity = Number(label.replace('1出', ''));
    this.setData({
      cavityIndex: index,
      currentCavityText: label,
      'form.cavity': cavity,
    }, () => this.recalculate());
  },

  onTonnageChange(event) {
    const index = Number(event.detail.value);
    const tonnage = Number(this.data.tonnageOptions[index].replace('T', ''));
    this.setData({
      tonnageIndex: index,
      currentTonnageText: this.data.tonnageOptions[index],
      'form.tonnage': tonnage,
    }, () => this.recalculate());
  },

  syncPickerIndexes() {
    const cavityIndex = CAVITY_OPTIONS.findIndex((item) => Number(item) === Number(this.data.form.cavity));
    const tonnageIndex = MACHINE_RATES.findIndex((item) => Number(item.tonnage) === Number(this.data.form.tonnage));
    this.setData({
      cavityIndex: cavityIndex >= 0 ? cavityIndex : 0,
      tonnageIndex: tonnageIndex >= 0 ? tonnageIndex : 0,
      currentCavityText: this.data.cavityOptions[cavityIndex >= 0 ? cavityIndex : 0],
      currentTonnageText: this.data.tonnageOptions[tonnageIndex >= 0 ? tonnageIndex : 0],
    });
  },

  recalculate() {
    const quote = calculateQuote(this.data.form);
    const result = {
      quote,
      cycleStatus: quote.cycle.ok ? `${quote.cycle.materialGroup.name} · ${quote.cycle.weightRange}` : quote.cycle.reason,
      cycleSecondsText: quote.cycle.cycleSeconds ? `${quote.cycle.cycleSeconds}s` : '待补',
      materialCostText: money(quote.material.unitMaterialCost),
      processingFeeText: money(quote.processing.unitProcessingFee),
      baseCostText: money(quote.totals.baseCost),
      profitText: money(quote.totals.profit),
      untaxedText: money(quote.totals.unitPriceUntaxed),
      vatText: money(quote.totals.vat),
      taxedText: money(quote.totals.unitPriceTaxed),
      materialRatioText: percent(quote.totals.materialRatio),
      capacityText: quote.processing.monthCapacity || 0,
      feedWeightText: quote.material.feedWeight,
      lossWeightText: quote.material.lossWeight,
    };
    this.setData({ result });
  },

  saveToSheet() {
    const product = {
      ...this.data.form,
      name: this.data.form.productName || '未命名产品',
    };
    addProductToSheet(product, 'manual');
    wx.showToast({ title: '已保存清单', icon: 'success' });
  },

  saveToLibrary() {
    const products = getProducts();
    const productName = this.data.form.productName || '未命名产品';
    const product = {
      id: `custom-${Date.now()}`,
      sku: '',
      name: productName,
      category: '自定义产品',
      material: this.data.form.material,
      materialModel: this.data.form.materialModel,
      materialPriceTax: Number(this.data.form.materialPriceTax || 0),
      weight: Number(this.data.form.weight || 0),
      gateWeight: Number(this.data.form.gateWeight || 0),
      cavity: Number(this.data.form.cavity || 1),
      tonnage: Number(this.data.form.tonnage || 90),
      imageUrl: this.data.form.imageUrl,
      secondaryFee: Number(this.data.form.secondaryFee || 0),
      packagingFee: Number(this.data.form.packagingFee || 0),
      freightFee: Number(this.data.form.freightFee || 0),
      inspectionFee: Number(this.data.form.inspectionFee || DEFAULTS.inspectionFee),
      adminFee: Number(this.data.form.adminFee || DEFAULTS.adminFee),
      publicFee: Number(this.data.form.publicFee || DEFAULTS.publicFee),
      tags: [productName, this.data.form.material, this.data.form.materialModel].filter(Boolean),
    };
    saveProducts([product, ...products]);
    wx.showToast({ title: '已保存产品库', icon: 'success' });
  },

  chooseImage() {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const imageUrl = res.tempFilePaths && res.tempFilePaths[0];
        if (imageUrl) {
          this.setData({ 'form.imageUrl': imageUrl });
        }
      },
    });
  },

  resetForm() {
    this.setData({ form: defaultForm() }, () => {
      this.syncPickerIndexes();
      this.recalculate();
    });
  },
});
