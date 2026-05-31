const { SEED_PRODUCTS } = require('../data/rules');
const {
  findMaterialGroup,
  normalizeCavity,
  lookupCycle,
  calculateQuote,
} = require('../utils/pricing');

const COLOR_WORDS = ['白色', '黑色', '透明', '本色', '红色', '黄色', '蓝色'];
const SHAPE_WORDS = ['按钮', '上盖', '外壳', '底座', '保护罩', '防护盖', '端子', '安装'];

function splitWords(text) {
  return String(text || '')
    .toUpperCase()
    .replace(/[，。；、,.。;:：\n\r\t]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function includesAny(text, words) {
  return words.filter((word) => String(text || '').includes(word));
}

function extractWeight(text) {
  const match = String(text || '').match(/(\d+(?:\.\d+)?)\s*(克|G|g)/);
  return match ? Number(match[1]) : 0;
}

function extractCavity(text) {
  const source = String(text || '');
  if (!source.includes('出')) return 0;
  return normalizeCavity(source);
}

function extractTonnage(text) {
  const match = String(text || '').match(/(\d+(?:\.\d+)?)\s*(吨|T|t)/);
  return match ? Number(match[1]) : 0;
}

function extractQuantity(text) {
  const source = String(text || '');
  const match = source.match(/(\d+(?:\.\d+)?)\s*(个|件|只|套|PCS|pcs)/);
  return match ? Number(match[1]) : 1;
}

function extractMaterialPrice(text) {
  const source = String(text || '');
  const match = source.match(/(?:材料|料价|单价|原料)[^\d]*(\d+(?:\.\d+)?)/)
    || source.match(/(\d+(?:\.\d+)?)\s*(元\/吨|每吨|\/吨)/);
  return match ? Number(match[1]) : 0;
}

function extractProfitRate(text) {
  const source = String(text || '');
  const match = source.match(/利润[^\d]*(\d+(?:\.\d+)?)\s*%/);
  return match ? Number(match[1]) / 100 : 0;
}

function extractMaterialKeyword(text) {
  const source = String(text || '').toUpperCase();
  const candidates = ['PC+ABS', 'ABS', 'PC', 'POM', 'PBT', 'PP+GF20%', 'PP+GF20', 'PP'];
  return candidates.find((item) => source.includes(item.toUpperCase())) || '';
}

function scoreProduct(description, product) {
  const text = String(description || '');
  const upperText = text.toUpperCase();
  const words = splitWords(description);
  const reasons = [];
  let score = 0;

  if (upperText.includes(String(product.sku || '').toUpperCase())) {
    score += 60;
    reasons.push('型号命中');
  }

  if (text.includes(product.name)) {
    score += 50;
    reasons.push('产品名称命中');
  }

  for (const word of words) {
    if (String(product.name || '').toUpperCase().includes(word)) score += 10;
    if (String(product.sku || '').toUpperCase().includes(word)) score += 12;
    if (String(product.material || '').toUpperCase().includes(word)) score += 8;
    if ((product.tags || []).join(' ').toUpperCase().includes(word)) score += 8;
  }

  const materialGroup = findMaterialGroup(description);
  const productGroup = findMaterialGroup(product.material);
  if (materialGroup && productGroup && materialGroup.id === productGroup.id) {
    score += 18;
    reasons.push('材料组接近');
  }

  const colors = includesAny(text, COLOR_WORDS);
  if (colors.length && colors.includes(product.color)) {
    score += 14;
    reasons.push(`颜色 ${product.color}`);
  }

  const shapes = includesAny(text, SHAPE_WORDS);
  const shapeHits = shapes.filter((shape) => product.name.includes(shape) || (product.tags || []).includes(shape));
  if (shapeHits.length) {
    score += shapeHits.length * 16;
    reasons.push(shapeHits.join('/'));
  }

  const weight = extractWeight(text);
  if (weight > 0) {
    const diff = Math.abs(weight - Number(product.weight || 0));
    if (diff <= 1) {
      score += 20;
      reasons.push('重量接近');
    } else if (diff <= 5) {
      score += 10;
      reasons.push('重量相近');
    }
  }

  const cavity = extractCavity(text);
  if (text.includes('出') && cavity === Number(product.cavity)) {
    score += 12;
    reasons.push(`出模数 ${cavity}`);
  }

  const tonnage = extractTonnage(text);
  if (tonnage > 0 && Math.abs(tonnage - Number(product.tonnage || 0)) <= 40) {
    score += 8;
    reasons.push('机台吨位相近');
  }

  const cycle = lookupCycle({ material: product.material, weight: product.weight, cavity: product.cavity });
  if (cycle.ok) {
    reasons.push(`${cycle.cycleSeconds}s`);
  }

  return {
    product,
    score,
    confidence: Math.min(99, Math.round(score)),
    reasons: reasons.length ? reasons.slice(0, 4) : ['常规候选'],
  };
}

function parseQuoteIntent(description) {
  const text = String(description || '');
  return {
    weight: extractWeight(text),
    cavity: extractCavity(text),
    tonnage: extractTonnage(text),
    quantity: extractQuantity(text),
    materialPriceTax: extractMaterialPrice(text),
    profitRate: extractProfitRate(text),
    materialKeyword: extractMaterialKeyword(text),
  };
}

function applyIntentToProduct(product, intent) {
  const quoteInput = {
    ...product,
    productName: product.name,
    quantity: intent.quantity || product.quantity || 1,
  };
  const applied = [];

  if (intent.weight > 0) {
    quoteInput.weight = intent.weight;
    applied.push(`单重 ${intent.weight}g`);
  }

  if (intent.cavity > 0) {
    quoteInput.cavity = intent.cavity;
    applied.push(`1出${intent.cavity}`);
  }

  if (intent.tonnage > 0) {
    quoteInput.tonnage = intent.tonnage;
    applied.push(`${intent.tonnage}T`);
  }

  if (intent.materialPriceTax > 0) {
    quoteInput.materialPriceTax = intent.materialPriceTax;
    applied.push(`料价 ${intent.materialPriceTax}元/吨`);
  }

  if (intent.profitRate > 0) {
    quoteInput.profitRate = intent.profitRate;
    applied.push(`利润 ${(intent.profitRate * 100).toFixed(0)}%`);
  }

  if (intent.cycleAdjustment > 0) {
    quoteInput.cycleAdjustment = intent.cycleAdjustment;
    applied.push(`加秒 ${intent.cycleAdjustment}s`);
  }

  ['secondaryFee', 'packagingFee', 'freightFee'].forEach((field) => {
    if (intent[field] > 0) {
      quoteInput[field] = intent[field];
      applied.push(`${field} ${intent[field]}`);
    }
  });

  if (intent.materialKeyword && !String(quoteInput.material || '').toUpperCase().includes(intent.materialKeyword.toUpperCase())) {
    quoteInput.material = `${intent.materialKeyword} ${quoteInput.material || ''}`.trim();
    applied.push(`材料 ${intent.materialKeyword}`);
  }

  return {
    quoteInput,
    applied,
  };
}

function applyModelSuggestionToProduct(product, suggestion) {
  const overrides = suggestion && suggestion.overrides ? suggestion.overrides : {};
  return applyIntentToProduct(product, {
    weight: Number(overrides.weight || 0),
    cavity: Number(overrides.cavity || 0),
    tonnage: Number(overrides.tonnage || 0),
    quantity: Number(overrides.quantity || 0),
    materialPriceTax: Number(overrides.materialPriceTax || 0),
    profitRate: Number(overrides.profitRate || 0),
    materialKeyword: overrides.material || '',
    cycleAdjustment: Number(overrides.cycleAdjustment || 0),
    secondaryFee: Number(overrides.secondaryFee || 0),
    packagingFee: Number(overrides.packagingFee || 0),
    freightFee: Number(overrides.freightFee || 0),
  });
}

function listMissingFields(quoteInput) {
  const missing = [];
  if (!quoteInput.material) missing.push('材料');
  if (!Number(quoteInput.weight)) missing.push('单重');
  if (!Number(quoteInput.cavity)) missing.push('出模数');
  if (!Number(quoteInput.tonnage)) missing.push('机台吨位');
  if (!Number(quoteInput.materialPriceTax)) missing.push('材料单价');
  return missing;
}

function buildAiQuoteItem(product, match, quoteInput, applied, extra = {}) {
  const quote = calculateQuote(quoteInput);
  const missingFields = listMissingFields(quoteInput);
  const priceReady = quote.cycle.ok && quote.processing.ok && !missingFields.length;

  return {
    ...match,
    product,
    id: product.id,
    quoteInput,
    quote,
    applied,
    missingFields,
    quantity: quoteInput.quantity,
    priceReady,
    ...extra,
  };
}

function generateAiQuotes(description, products = SEED_PRODUCTS) {
  const intent = parseQuoteIntent(description);
  return suggestProducts(description, products).map((item) => {
    const { quoteInput, applied } = applyIntentToProduct(item.product, intent);
    return buildAiQuoteItem(item.product, item, quoteInput, applied, { source: 'local' });
  });
}

function generateAiQuotesFromModel(modelItems, products = SEED_PRODUCTS) {
  return (modelItems || [])
    .map((suggestion, index) => {
      const product = products.find((item) => item.id === suggestion.productId);
      if (!product) return null;
      const { quoteInput, applied } = applyModelSuggestionToProduct(product, suggestion);
      const confidence = Math.min(99, Math.max(1, Math.round(Number(suggestion.confidence || 90))));
      const match = {
        score: confidence,
        confidence,
        reasons: [suggestion.reason || '大模型匹配'].filter(Boolean),
      };
      return buildAiQuoteItem(product, match, quoteInput, applied, {
        source: 'llm',
        modelRank: index + 1,
      });
    })
    .filter(Boolean);
}

function suggestProducts(description, products = SEED_PRODUCTS) {
  const text = String(description || '').trim();
  if (!text) {
    return products.slice(0, 5).map((product, index) => ({
      product,
      score: 30 - index,
      confidence: 65 - index * 4,
      reasons: ['产品库常用项'],
    }));
  }

  return products
    .map((product) => scoreProduct(text, product))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}

module.exports = {
  suggestProducts,
  scoreProduct,
  parseQuoteIntent,
  generateAiQuotes,
  generateAiQuotesFromModel,
};
