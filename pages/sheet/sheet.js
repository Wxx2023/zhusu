const {
  getQuoteSheet,
  saveQuoteSheet,
  removeLine,
  clearSheet,
  summarizeSheet,
} = require('../../services/storage');
const { money, percent } = require('../../utils/pricing');

Page({
  data: {
    sheet: {},
    lines: [],
    summary: {},
  },

  onShow() {
    this.loadSheet();
  },

  loadSheet() {
    const sheet = getQuoteSheet();
    const summary = summarizeSheet(sheet);
    const lines = (sheet.lines || []).map((line) => {
      const quote = line.quote;
      const qty = Number(line.quantity || 1);
      return {
        ...line,
        qty,
        skuText: line.sku || '无型号',
        cycleText: quote.cycle.cycleSeconds ? `${quote.cycle.cycleSeconds}s` : '待补',
        materialCostText: money(quote.material.unitMaterialCost),
        processingFeeText: money(quote.processing.unitProcessingFee),
        untaxedText: money(quote.totals.unitPriceUntaxed),
        taxedText: money(quote.totals.unitPriceTaxed),
        subtotalText: money(quote.totals.unitPriceTaxed * qty),
        materialRatioText: percent(quote.totals.materialRatio),
      };
    });

    this.setData({
      sheet,
      lines,
      summary: {
        ...summary,
        totalUntaxedText: money(summary.totalUntaxed),
        totalTaxedText: money(summary.totalTaxed),
      },
    });
  },

  onSheetInput(event) {
    const field = event.currentTarget.dataset.field;
    const sheet = {
      ...this.data.sheet,
      [field]: event.detail.value,
    };
    saveQuoteSheet(sheet);
    this.loadSheet();
  },

  onQtyInput(event) {
    const id = event.currentTarget.dataset.id;
    const value = Number(event.detail.value || 1);
    const sheet = getQuoteSheet();
    const lines = (sheet.lines || []).map((line) => (
      line.id === id ? { ...line, quantity: value } : line
    ));
    saveQuoteSheet({ ...sheet, lines });
    this.loadSheet();
  },

  removeLine(event) {
    removeLine(event.currentTarget.dataset.id);
    this.loadSheet();
  },

  clearSheet() {
    wx.showModal({
      title: '清空报价清单',
      content: '确认清空当前清单吗？',
      success: (res) => {
        if (res.confirm) {
          clearSheet();
          this.loadSheet();
        }
      },
    });
  },

  copySummary() {
    const sheet = this.data.sheet;
    const lines = this.data.lines;
    const rows = [
      `报价单号：${sheet.quoteNo || ''}`,
      `客户名称：${sheet.customerName || ''}`,
      `联系人：${sheet.contactName || ''}`,
      `联系电话：${sheet.phone || ''}`,
      '',
      '产品明细：',
      ...lines.map((line, index) => {
        const quote = line.quote;
        return [
          `${index + 1}. ${line.name}`,
          `型号：${line.sku || '-'}`,
          `出模：${quote.input.cavityText}`,
          `材料：${quote.input.material}`,
          `单重：${quote.material.productWeight}g`,
          `周期：${line.cycleText}`,
          `机台：${quote.input.tonnage}T`,
          `数量：${line.qty}`,
          `未税：${line.untaxedText}`,
          `含税：${line.taxedText}`,
          `小计：${line.subtotalText}`,
        ].join(' | ');
      }),
      '',
      `未税合计：${money(this.data.summary.totalUntaxed || 0)}`,
      `含税合计：${money(this.data.summary.totalTaxed || 0)}`,
      `生成时间：${new Date().toLocaleString()}`,
    ];

    wx.setClipboardData({
      data: rows.join('\n'),
      success: () => wx.showToast({ title: '已复制', icon: 'success' }),
    });
  },
});
