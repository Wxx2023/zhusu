const {
  MATERIAL_GROUPS,
  CAVITY_OPTIONS,
  CYCLE_TABLE,
  MACHINE_RATES,
  DEFAULTS,
} = require('../data/rules');

function toNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = Number(String(value).replace(/,/g, '').replace('%', '').trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function round(value, digits = 6) {
  const base = 10 ** digits;
  return Math.round((toNumber(value) + Number.EPSILON) * base) / base;
}

function money(value) {
  return round(value, 4).toFixed(4);
}

function percent(value) {
  return `${round(toNumber(value) * 100, 2).toFixed(2)}%`;
}

function normalizeCavity(input) {
  if (typeof input === 'number') return input;
  const text = String(input || '').trim();
  const cavityMatch = text.match(/出\s*(\d+)/);
  if (cavityMatch) return Number(cavityMatch[1]);
  const numberMatch = text.match(/\d+/);
  return numberMatch ? Number(numberMatch[0]) : 1;
}

function cavityLabel(cavity) {
  return `1出${normalizeCavity(cavity)}`;
}

function normalizeText(text) {
  return String(text || '').toUpperCase().replace(/\s+/g, '');
}

function findMaterialGroup(materialText) {
  const normalized = normalizeText(materialText);
  if (!normalized) return null;

  for (const group of MATERIAL_GROUPS) {
    const hit = group.aliases.some((alias) => normalized.includes(normalizeText(alias)));
    if (hit) return group;
  }

  return null;
}

function findCycleRow(materialText, weight) {
  const group = findMaterialGroup(materialText);
  const productWeight = toNumber(weight);
  if (!group || productWeight <= 0) return null;

  return CYCLE_TABLE.find((row) => {
    const inGroup = row.materialGroupId === group.id;
    const inRange = productWeight >= row.minWeight && productWeight <= row.maxWeight;
    return inGroup && inRange;
  }) || null;
}

function lookupCycle({ material, weight, cavity }) {
  const normalizedCavity = normalizeCavity(cavity);
  const row = findCycleRow(material, weight);
  const group = findMaterialGroup(material);

  if (!row) {
    return {
      ok: false,
      cycleSeconds: 0,
      cavity: normalizedCavity,
      materialGroup: group,
      reason: '未匹配到材料组或产品单重范围',
    };
  }

  const cycleSeconds = row.cycles[normalizedCavity];
  if (!cycleSeconds) {
    return {
      ok: false,
      cycleSeconds: 0,
      cavity: normalizedCavity,
      materialGroup: group,
      weightRange: row.weightRange,
      reason: '该重量范围暂不支持这个出模数',
    };
  }

  return {
    ok: true,
    cycleSeconds,
    cavity: normalizedCavity,
    materialGroup: group,
    weightRange: row.weightRange,
  };
}

function lookupMachineRate(tonnage) {
  const target = toNumber(tonnage);
  if (target <= 0) return null;

  const exact = MACHINE_RATES.find((item) => item.tonnage === target);
  if (exact) return { ...exact, exact: true };

  const sorted = [...MACHINE_RATES].sort((a, b) => a.tonnage - b.tonnage);
  const nearestUpper = sorted.find((item) => item.tonnage >= target);
  const rate = nearestUpper || sorted[sorted.length - 1];
  return { ...rate, exact: false, requestedTonnage: target };
}

function calculateProcessing({ cycleSeconds, cavity, tonnage }) {
  const cycle = toNumber(cycleSeconds);
  const normalizedCavity = normalizeCavity(cavity);
  const rate = lookupMachineRate(tonnage);

  if (!rate || cycle <= 0 || normalizedCavity <= 0) {
    return {
      ok: false,
      unitProcessingFee: 0,
      hourlyShots: 0,
      hourlyOutput: 0,
      dayCapacity22h: 0,
      halfDayCapacity12h: 0,
      monthCapacity: 0,
      rate,
    };
  }

  const hourlyShots = 3600 / cycle;
  const hourlyOutput = hourlyShots * normalizedCavity;
  const unitProcessingFee = rate.hourFee22h / hourlyOutput;

  return {
    ok: true,
    rate,
    unitProcessingFeeRaw: unitProcessingFee,
    hourlyShots: round(hourlyShots, 6),
    hourlyOutput: round(hourlyOutput, 6),
    unitProcessingFee: round(unitProcessingFee, 6),
    dayCapacity22h: round(hourlyOutput * DEFAULTS.workHours, 2),
    halfDayCapacity12h: round(hourlyOutput * DEFAULTS.halfDayHours, 2),
    monthCapacity: round(hourlyOutput * DEFAULTS.workHours * DEFAULTS.monthDays, 2),
  };
}

function calculateMaterial({ weight, gateWeight, cavity, materialPriceTax, lossRate }) {
  const normalizedCavity = normalizeCavity(cavity);
  const productWeight = toNumber(weight);
  const gateTotalWeight = toNumber(gateWeight);
  const gateShareWeight = normalizedCavity > 0 ? gateTotalWeight / normalizedCavity : 0;
  const lossWeight = productWeight * toNumber(lossRate, DEFAULTS.lossRate);
  const feedWeight = productWeight + gateShareWeight + lossWeight;
  const unitMaterialCost = feedWeight * toNumber(materialPriceTax) / 1000000 / (1 + DEFAULTS.taxRate);

  return {
    unitMaterialCostRaw: unitMaterialCost,
    productWeight: round(productWeight, 4),
    gateShareWeight: round(gateShareWeight, 4),
    lossWeight: round(lossWeight, 4),
    feedWeight: round(feedWeight, 4),
    unitMaterialCost: round(unitMaterialCost, 6),
  };
}

function calculateQuote(input) {
  const cavity = normalizeCavity(input.cavity || input.cavityText);
  const lossRate = toNumber(input.lossRate, DEFAULTS.lossRate);
  const profitRate = toNumber(input.profitRate, DEFAULTS.profitRate);
  const cycleLookup = lookupCycle({ material: input.material, weight: input.weight, cavity });
  const manualCycle = toNumber(input.cycleSeconds, 0);
  const cycleAdjustment = toNumber(input.cycleAdjustment, 0);
  const cycleSeconds = (manualCycle || cycleLookup.cycleSeconds || 0) + cycleAdjustment;
  const material = calculateMaterial({
    weight: input.weight,
    gateWeight: input.gateWeight,
    cavity,
    materialPriceTax: input.materialPriceTax,
    lossRate,
  });
  const processing = calculateProcessing({
    cycleSeconds,
    cavity,
    tonnage: input.tonnage,
  });
  const secondaryFee = toNumber(input.secondaryFee);
  const packagingFee = toNumber(input.packagingFee);
  const freightFee = toNumber(input.freightFee);
  const inspectionFee = toNumber(input.inspectionFee, DEFAULTS.inspectionFee);
  const adminFee = toNumber(input.adminFee, DEFAULTS.adminFee);
  const publicFee = toNumber(input.publicFee, DEFAULTS.publicFee);
  const otherFees = secondaryFee + packagingFee + freightFee + inspectionFee + adminFee + publicFee;
  const materialCost = material.unitMaterialCostRaw || material.unitMaterialCost;
  const processingFee = processing.unitProcessingFeeRaw || processing.unitProcessingFee;
  const baseCost = materialCost + processingFee + otherFees;
  const profit = baseCost * profitRate;
  const unitPriceUntaxed = baseCost + profit;
  const vat = unitPriceUntaxed * DEFAULTS.taxRate;
  const unitPriceTaxed = unitPriceUntaxed + vat;
  const materialRatio = unitPriceUntaxed > 0 ? material.unitMaterialCost / unitPriceUntaxed : 0;

  return {
    input: {
      ...input,
      cavity,
      cavityText: cavityLabel(cavity),
      profitRate,
      lossRate,
    },
    cycle: {
      ...cycleLookup,
      cycleSeconds: round(cycleSeconds, 2),
      adjustment: cycleAdjustment,
    },
    material,
    processing,
    fees: {
      secondaryFee: round(secondaryFee, 6),
      packagingFee: round(packagingFee, 6),
      freightFee: round(freightFee, 6),
      inspectionFee: round(inspectionFee, 6),
      adminFee: round(adminFee, 6),
      publicFee: round(publicFee, 6),
      otherFees: round(otherFees, 6),
    },
    totals: {
      baseCost: round(baseCost, 6),
      profit: round(profit, 6),
      unitPriceUntaxed: round(unitPriceUntaxed, 6),
      vat: round(vat, 6),
      unitPriceTaxed: round(unitPriceTaxed, 6),
      materialRatio: round(materialRatio, 6),
    },
  };
}

function createQuoteLine(product, source = 'manual') {
  const quote = calculateQuote(product);
  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    productId: product.id || '',
    sku: product.sku || '',
    name: product.name || product.productName || '未命名产品',
    source,
    quantity: toNumber(product.quantity, 1),
    quote,
    createdAt: new Date().toISOString(),
  };
}

module.exports = {
  toNumber,
  round,
  money,
  percent,
  normalizeCavity,
  cavityLabel,
  findMaterialGroup,
  lookupCycle,
  lookupMachineRate,
  calculateProcessing,
  calculateMaterial,
  calculateQuote,
  createQuoteLine,
  CAVITY_OPTIONS,
};
