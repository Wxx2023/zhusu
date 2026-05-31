const assert = require('assert');
const { calculateQuote, lookupCycle, calculateProcessing } = require('../utils/pricing');
const { generateAiQuotes, generateAiQuotesFromModel } = require('../services/ai');

const firstExcelLine = {
  name: '0U7P62BA 52-1 关闭按钮',
  cavity: '1出2',
  material: 'PC H2000R(R) CAR732B(白色)',
  materialModel: 'H2000R(R) CAR732B(白色)',
  weight: 2.2,
  gateWeight: 0,
  materialPriceTax: 23000,
  tonnage: 120,
  inspectionFee: 0.02,
  adminFee: 0.02,
  publicFee: 0.02,
};

const secondExcelLine = {
  ...firstExcelLine,
  name: '0U7P62BA 53-1 自锁按钮',
  weight: 2.5,
};

const cycle = lookupCycle({ material: firstExcelLine.material, weight: firstExcelLine.weight, cavity: firstExcelLine.cavity });
assert.equal(cycle.ok, true);
assert.equal(cycle.cycleSeconds, 18);
assert.equal(cycle.weightRange, '0.1克-3克');

const processing = calculateProcessing({ cycleSeconds: 18, cavity: 2, tonnage: 120 });
assert.equal(processing.unitProcessingFee, 0.09);
assert.equal(processing.monthCapacity, 255200);

const firstQuote = calculateQuote(firstExcelLine);
assert.equal(firstQuote.material.lossWeight, 0.066);
assert.equal(firstQuote.material.feedWeight, 2.266);
assert.equal(firstQuote.material.unitMaterialCost, 0.046122);
assert.equal(firstQuote.processing.unitProcessingFee, 0.09);
assert.equal(firstQuote.totals.profit, 0.039224);
assert.equal(firstQuote.totals.unitPriceTaxed, 0.265942);

const secondQuote = calculateQuote(secondExcelLine);
assert.equal(secondQuote.material.lossWeight, 0.075);
assert.equal(secondQuote.material.feedWeight, 2.575);
assert.equal(secondQuote.material.unitMaterialCost, 0.052412);
assert.equal(secondQuote.totals.unitPriceTaxed, 0.27447);

const aiQuotes = generateAiQuotes('客户要白色 PC 关闭按钮，2.2克，1出2，120吨机台，材料单价23000，数量5000个');
assert.ok(aiQuotes.length > 0);
assert.equal(aiQuotes[0].priceReady, true);
assert.equal(aiQuotes[0].quoteInput.weight, 2.2);
assert.equal(aiQuotes[0].quoteInput.cavity, 2);
assert.equal(aiQuotes[0].quoteInput.tonnage, 120);
assert.equal(aiQuotes[0].quoteInput.quantity, 5000);
assert.equal(aiQuotes[0].quote.totals.unitPriceTaxed, 0.265942);

const modelQuotes = generateAiQuotesFromModel([
  {
    productId: 'p-0u7p62ba-52',
    confidence: 92,
    reason: '模型匹配关闭按钮',
    overrides: {
      weight: 2.2,
      cavity: 2,
      tonnage: 120,
      materialPriceTax: 23000,
      quantity: 5000,
    },
  },
]);
assert.equal(modelQuotes[0].source, 'llm');
assert.equal(modelQuotes[0].priceReady, true);
assert.equal(modelQuotes[0].quote.totals.unitPriceTaxed, 0.265942);

console.log('pricing rules match the Excel sample lines');
