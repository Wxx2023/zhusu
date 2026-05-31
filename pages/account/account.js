const {
  getEnterpriseProfile,
  saveEnterpriseProfile,
  getProducts,
  getQuoteSheet,
} = require('../../services/storage');
const {
  getAiConfig,
  saveAiConfig,
  refreshProductKnowledge,
  getProductKnowledgeStats,
} = require('../../services/llm');

Page({
  data: {
    profile: {},
    aiConfig: {},
    knowledgeStats: {
      productCount: 0,
      updatedAtText: '未学习',
    },
    stats: {
      productCount: 0,
      lineCount: 0,
    },
  },

  onShow() {
    const profile = getEnterpriseProfile();
    const products = getProducts();
    const sheet = getQuoteSheet();
    this.setData({
      profile,
      aiConfig: getAiConfig(),
      knowledgeStats: this.formatKnowledgeStats(getProductKnowledgeStats()),
      stats: {
        productCount: products.length,
        lineCount: (sheet.lines || []).length,
      },
    });
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({
      [`profile.${field}`]: event.detail.value,
    });
  },

  saveProfile() {
    saveEnterpriseProfile(this.data.profile);
    wx.showToast({ title: '已保存', icon: 'success' });
  },

  onAiConfigInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({
      [`aiConfig.${field}`]: event.detail.value,
    });
  },

  onAiEnabledChange(event) {
    this.setData({
      'aiConfig.enabled': event.detail.value,
    });
  },

  saveAiApiConfig() {
    saveAiConfig(this.data.aiConfig);
    wx.showToast({ title: 'AI设置已保存', icon: 'success' });
  },

  trainProductLibrary() {
    const knowledge = refreshProductKnowledge(getProducts());
    this.setData({
      knowledgeStats: this.formatKnowledgeStats(knowledge),
    });
    wx.showToast({ title: '产品库已学习', icon: 'success' });
  },

  formatKnowledgeStats(stats) {
    if (!stats || !stats.updatedAt) {
      return {
        productCount: stats && stats.productCount ? stats.productCount : 0,
        updatedAtText: '未学习',
      };
    }
    return {
      productCount: stats.productCount || 0,
      updatedAtText: new Date(stats.updatedAt).toLocaleString(),
    };
  },

  login() {
    wx.showToast({ title: '企业登录已预留', icon: 'none' });
  },
});
