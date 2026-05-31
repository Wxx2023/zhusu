const { generateAiQuotesFromModel } = require('./ai');

const STORAGE_KEY = 'aiApiConfig';
const KNOWLEDGE_KEY = 'aiProductKnowledge';

function defaultAiConfig() {
  return {
    enabled: false,
    apiBaseUrl: '',
    apiKey: '',
    model: '',
    temperature: '0.2',
  };
}

function getAiConfig() {
  return {
    ...defaultAiConfig(),
    ...(wx.getStorageSync(STORAGE_KEY) || {}),
  };
}

function saveAiConfig(config) {
  wx.setStorageSync(STORAGE_KEY, {
    ...defaultAiConfig(),
    ...(config || {}),
  });
}

function isAiConfigReady(config) {
  return Boolean(config && config.enabled && config.apiBaseUrl && config.apiKey && config.model);
}

function normalizeApiUrl(apiBaseUrl) {
  const base = String(apiBaseUrl || '').trim().replace(/\/$/, '');
  if (!base) return '';
  if (base.endsWith('/chat/completions')) return base;
  return `${base}/chat/completions`;
}

function compactProducts(products) {
  return (products || []).slice(0, 120).map((product) => ({
    id: product.id,
    sku: product.sku || '',
    name: product.name || '',
    category: product.category || '',
    material: product.material || '',
    materialModel: product.materialModel || '',
    materialPriceTax: Number(product.materialPriceTax || 0),
    weight: Number(product.weight || 0),
    gateWeight: Number(product.gateWeight || 0),
    cavity: Number(product.cavity || 0),
    tonnage: Number(product.tonnage || 0),
    color: product.color || '',
    tags: product.tags || [],
  }));
}

function refreshProductKnowledge(products) {
  const knowledge = {
    products: compactProducts(products),
    productCount: (products || []).length,
    updatedAt: Date.now(),
  };
  wx.setStorageSync(KNOWLEDGE_KEY, knowledge);
  return knowledge;
}

function getProductKnowledgeStats() {
  const knowledge = wx.getStorageSync(KNOWLEDGE_KEY);
  if (!knowledge) {
    return {
      productCount: 0,
      updatedAt: 0,
    };
  }
  return {
    productCount: knowledge.productCount || 0,
    updatedAt: knowledge.updatedAt || 0,
  };
}

function getProductKnowledge(products) {
  const knowledge = wx.getStorageSync(KNOWLEDGE_KEY);
  if (knowledge && knowledge.products && knowledge.products.length) {
    return knowledge.products;
  }
  return compactProducts(products);
}

function buildMessages(description, products) {
  return [
    {
      role: 'system',
      content: [
        '你是注塑产品报价系统的产品库匹配助手。',
        '你的任务是根据销售描述，从产品库选择最匹配的产品，并提取可覆盖报价参数。',
        '不要自己计算价格，价格由系统公式计算。',
        '只返回严格 JSON，不要 Markdown，不要解释。',
        'JSON 格式：{"items":[{"productId":"产品id","confidence":90,"reason":"匹配原因","overrides":{"weight":2.2,"cavity":2,"tonnage":120,"materialPriceTax":23000,"quantity":5000,"material":"PC","profitRate":0.2}}]}',
        'overrides 里只放销售描述明确提到或你非常确信要覆盖的字段。',
      ].join('\n'),
    },
    {
      role: 'user',
      content: JSON.stringify({
        salesDescription: description || '',
        products: getProductKnowledge(products),
      }),
    },
  ];
}

function requestChatCompletions(config, messages) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: normalizeApiUrl(config.apiBaseUrl),
      method: 'POST',
      timeout: 30000,
      header: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      data: {
        model: config.model,
        messages,
        temperature: Number(config.temperature || 0.2),
      },
      success: (res) => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`API ${res.statusCode}`));
          return;
        }
        resolve(res.data);
      },
      fail: (err) => reject(err),
    });
  });
}

function parseJsonContent(content) {
  const raw = String(content || '').trim()
    .replace(/^```json/i, '')
    .replace(/^```/, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(raw);
  } catch (error) {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(raw.slice(start, end + 1));
    }
    throw error;
  }
}

function normalizeModelItems(payload) {
  if (!payload) return [];
  if (Array.isArray(payload.items)) return payload.items;
  if (Array.isArray(payload.candidates)) return payload.candidates;
  if (Array.isArray(payload.products)) return payload.products;
  return [];
}

async function generateLlmQuotes(description, products, config = getAiConfig()) {
  if (!isAiConfigReady(config)) {
    return {
      ok: false,
      reason: '未配置 AI API',
      quotes: [],
    };
  }

  const data = await requestChatCompletions(config, buildMessages(description, products));
  const content = data && data.choices && data.choices[0] && data.choices[0].message
    ? data.choices[0].message.content
    : '';
  const payload = parseJsonContent(content);
  const quotes = generateAiQuotesFromModel(normalizeModelItems(payload), products);

  return {
    ok: quotes.length > 0,
    reason: quotes.length ? '大模型报价' : '模型未返回可用产品',
    quotes,
    raw: payload,
  };
}

module.exports = {
  defaultAiConfig,
  getAiConfig,
  saveAiConfig,
  isAiConfigReady,
  refreshProductKnowledge,
  getProductKnowledgeStats,
  generateLlmQuotes,
};
