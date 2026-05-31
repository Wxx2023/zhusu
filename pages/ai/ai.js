const { getProducts, addProductToSheet } = require('../../services/storage');
const { generateAiQuotes } = require('../../services/ai');
const { generateLlmQuotes, getAiConfig, isAiConfigReady } = require('../../services/llm');
const { money, percent } = require('../../utils/pricing');

Page({
  data: {
    description: '',
    quotes: [],
    loading: false,
    quoteSource: '本地产品库报价',
  },

  onShow() {
    if (!this.data.quotes.length) {
      this.runAiQuote();
    }
  },

  onInput(event) {
    this.setData({ description: event.detail.value });
  },

  async runAiQuote() {
    const products = getProducts();
    const config = getAiConfig();
    let source = isAiConfigReady(config) ? '大模型报价' : '本地产品库报价';
    let quoteItems = [];

    this.setData({ loading: true, quoteSource: source });

    if (isAiConfigReady(config)) {
      try {
        const result = await generateLlmQuotes(this.data.description, products, config);
        if (result.ok) {
          quoteItems = result.quotes;
          source = result.reason;
        } else {
          quoteItems = generateAiQuotes(this.data.description, products);
          source = `${result.reason}，已切换本地报价`;
        }
      } catch (error) {
        quoteItems = generateAiQuotes(this.data.description, products);
        source = 'AI API 调用失败，已切换本地报价';
      }
    } else {
      quoteItems = generateAiQuotes(this.data.description, products);
    }

    const quotes = quoteItems.map((item) => {
      const quote = item.quote;
      return {
        ...item,
        skuText: item.product.sku || '无型号',
        priceText: item.priceReady ? `¥${money(quote.totals.unitPriceTaxed)}` : '待补',
        untaxedText: item.priceReady ? `¥${money(quote.totals.unitPriceUntaxed)}` : '待补',
        materialCostText: `¥${money(quote.material.unitMaterialCost)}`,
        processingFeeText: item.priceReady ? `¥${money(quote.processing.unitProcessingFee)}` : '待补',
        cycleText: quote.cycle.cycleSeconds ? `${quote.cycle.cycleSeconds}s` : '待补',
        capacityText: quote.processing.monthCapacity || 0,
        materialRatioText: percent(quote.totals.materialRatio),
        reasonsText: item.reasons.join(' · '),
        appliedText: item.applied.length ? item.applied.join(' · ') : '按产品库参数报价',
        missingText: item.missingFields.length ? item.missingFields.join('、') : '',
        sourceText: item.source === 'llm' ? '大模型' : '本地',
      };
    });
    this.setData({ quotes, loading: false, quoteSource: source });
  },

  addToSheet(event) {
    const item = this.findQuote(event.currentTarget.dataset.id);
    if (!item) return;
    if (!item.priceReady) {
      wx.showToast({ title: '请先补齐报价参数', icon: 'none' });
      return;
    }
    addProductToSheet(item.quoteInput, 'ai-quote');
    wx.showToast({ title: '已加入清单', icon: 'success' });
  },

  editQuote(event) {
    const item = this.findQuote(event.currentTarget.dataset.id);
    if (!item) return;
    getApp().globalData.quoteDraft = item.quoteInput;
    wx.switchTab({ url: '/pages/quote/quote' });
  },

  findQuote(id) {
    return this.data.quotes.find((item) => item.id === id);
  },
});
