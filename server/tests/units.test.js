const { convert, toGrams, prettify } = require('../src/utils/units');
const { statusOf } = require('../src/services/inventoryService');
const { costOf } = require('../src/services/pricingService');
const { nutritionFor } = require('../src/services/nutritionService');
const { niceQty } = require('../src/services/groceryService');

describe('unit conversion', () => {
  test('same dimension', () => {
    expect(convert(1.5, 'kg', 'g')).toBe(1500);
    expect(convert(2, 'tbsp', 'ml')).toBe(30);
    expect(convert(1, 'dozen', 'pc')).toBe(12);
  });
  test('cross dimension uses ingredient hints', () => {
    expect(toGrams(2, 'pc', { gramsPerPiece: 50 })).toBe(100);
    expect(convert(100, 'g', 'pc', { gramsPerPiece: 50 })).toBe(2);
    expect(convert(1, 'l', 'g', { densityGPerMl: 0.92 })).toBeCloseTo(920);
    expect(convert(2, 'pc', 'g', {})).toBeNull(); // unknown piece weight
  });
  test('prettify', () => {
    expect(prettify(1500, 'g')).toEqual({ quantity: 1.5, unit: 'kg' });
    expect(prettify(250, 'ml')).toEqual({ quantity: 250, unit: 'ml' });
  });
  test('shopping rounding always rounds up', () => {
    expect(niceQty(133.33, 'ml')).toBe(135);
    expect(niceQty(12.2, 'g')).toBe(13);
    expect(niceQty(0.33, 'kg')).toBe(0.35);
  });
});

describe('pricing & nutrition', () => {
  const tomato = { _id: 't', price: 3, priceUnit: 'kg', gramsPerPiece: 120, nutritionPer100g: { calories: 18, protein: 0.9, carbs: 3.9, fat: 0.2, fiber: 1.2, sugar: 2.6 } };
  test('cost converts pieces to price unit', () => {
    expect(costOf(500, 'g', tomato, {})).toBe(1.5);
    expect(costOf(2, 'pc', tomato, {})).toBe(0.72);
  });
  test('user price override and currency rate', () => {
    const prefs = { priceOverrides: new Map([['t', 4]]), currencyRate: 2 };
    expect(costOf(1, 'kg', tomato, prefs)).toBe(8);
  });
  test('nutrition per quantity', () => {
    const n = nutritionFor(200, 'g', tomato);
    expect(n.calories).toBeCloseTo(36);
    expect(n.protein).toBeCloseTo(1.8);
    expect(nutritionFor(1, 'pc', { nutritionPer100g: { calories: 10 } })).toBeNull();
  });
});

describe('inventory status', () => {
  const day = 86400000;
  test('expired / expiring / fresh / low stock', () => {
    expect(statusOf({ quantity: 5, expiryDate: new Date(Date.now() - 2 * day) }).status).toBe('expired');
    expect(statusOf({ quantity: 5, expiryDate: new Date(Date.now() + 1 * day) }, 3).status).toBe('expiring_soon');
    expect(statusOf({ quantity: 5, expiryDate: new Date(Date.now() + 10 * day) }, 3).status).toBe('fresh');
    const s = statusOf({ quantity: 1, lowStockThreshold: 2, expiryDate: new Date(Date.now() + 1 * day) }, 3);
    expect(s.status).toBe('expiring_soon');
    expect(s.flags).toContain('low_stock');
    expect(statusOf({ quantity: 0 }).status).toBe('low_stock');
  });
});
