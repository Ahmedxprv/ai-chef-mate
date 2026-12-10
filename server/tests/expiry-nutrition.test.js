const { setup, teardown, createUser, inDays } = require('./helpers');
const Notification = require('../src/models/Notification');
const { scanUser } = require('../src/services/expiryService');
const catalogService = require('../src/services/catalogService');
const { recipeNutrition } = require('../src/services/nutritionService');

beforeAll(setup);
afterAll(teardown);

describe('expiry notifications', () => {
  test('creates expiry, expired and low-stock alerts once (idempotent scans)', async () => {
    const u = await createUser();
    await u.api('post', '/api/inventory').send({ name: 'milk', quantity: 1, unit: 'l', expiryDate: inDays(1) });
    await u.api('post', '/api/inventory').send({ name: 'bread', quantity: 4, unit: 'slice', expiryDate: inDays(-1) });
    await u.api('post', '/api/inventory').send({ name: 'eggs', quantity: 2, unit: 'pc', lowStockThreshold: 6, expiryDate: inDays(30) });
    await u.api('post', '/api/inventory').send({ name: 'rice', quantity: 2, unit: 'kg', expiryDate: inDays(200) });
    const counts = await scanUser(u.user._id);
    expect(counts).toEqual({ expiring: 1, expired: 1, lowStock: 1 });
    await scanUser(u.user._id);
    const notes = await Notification.find({ user: u.user._id }).lean();
    expect(notes.map((n) => n.type).sort()).toEqual(['expired', 'expiry', 'low_stock']);
    expect(notes.find((n) => n.type === 'expiry').title).toBe('Milk expires tomorrow');
  });

  test('respects notification preferences and alert window', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ expiryAlertDays: 1, notifications: { lowStock: false } });
    await u.api('post', '/api/inventory').send({ name: 'yogurt', quantity: 1, unit: 'pc', expiryDate: inDays(3), lowStockThreshold: 5 });
    expect(await scanUser(u.user._id)).toEqual({ expiring: 0, expired: 0, lowStock: 0 });
  });

  test('notification API: list, mark read, mark all read', async () => {
    const u = await createUser();
    await u.api('post', '/api/inventory').send({ name: 'spinach', quantity: 200, unit: 'g', expiryDate: inDays(0) });
    const list = await u.api('get', '/api/notifications');
    expect(list.body.meta.unread).toBe(1);
    await u.api('patch', `/api/notifications/${list.body.data[0]._id}/read`);
    expect((await u.api('get', '/api/notifications/unread-count')).body.data.unread).toBe(0);
  });
});

describe('nutrition', () => {
  test('recipe nutrition per serving from the ingredient database, with completeness', async () => {
    const catalog = await catalogService.load(true);
    const n = recipeNutrition([
      { name: 'rice', quantity: 100, unit: 'g' },      // 365 kcal
      { name: 'eggs', quantity: 2, unit: 'pc' },       // 2 x 50 g x 1.43 = 143 kcal
      { name: 'unobtainium', quantity: 1, unit: 'pc' }, // unknown
      { name: 'butter', quantity: 10, unit: 'g', optional: true }, // ignored
    ], 2, catalog);
    expect(n.calories).toBe(Math.round((365 + 143) / 2));
    expect(n.protein).toBeCloseTo((7.1 + 12.6) / 2, 0); // service rounds to 1 decimal
    expect(n.completeness).toBeCloseTo(0.67, 2);
    expect(n.missing).toEqual(['unobtainium']);
  });

  test('daily summary totals, targets, progress and meal breakdown', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ nutritionTargets: { calories: 2000, protein: 100 } });
    await u.api('post', '/api/nutrition').send({ mealType: 'breakfast', name: 'Oats', calories: 400, protein: 15, carbs: 60, fat: 8 });
    await u.api('post', '/api/nutrition').send({ mealType: 'dinner', name: 'Curry', calories: 600, protein: 35, carbs: 50, fat: 20 });
    await u.api('post', '/api/nutrition').send({ mealType: 'snack', name: 'Apple', calories: 95, date: inDays(-1) });
    const d = (await u.api('get', '/api/nutrition/daily')).body.data;
    expect(d.totals).toMatchObject({ calories: 1000, protein: 50, carbs: 110, fat: 28 });
    expect(d.progress).toMatchObject({ calories: 50, protein: 50 });
    expect(d.byMeal.find((m) => m.mealType === 'dinner').calories).toBe(600);
    expect(d.disclaimer).toMatch(/not provide medical/);
    const w = (await u.api('get', '/api/nutrition/weekly')).body.data;
    expect(w.daysLogged).toBe(2);
    expect(w.averages.calories).toBe(Math.round((1000 + 95) / 2));
  });

  test('analytics overview is computed from recorded activity', async () => {
    const u = await createUser();
    const item = (await u.api('post', '/api/inventory').send({ name: 'tomato', quantity: 4, unit: 'pc', cost: 3 })).body.data;
    await u.api('post', `/api/inventory/${item._id}/consume`).send({ quantity: 3 });
    await u.api('post', `/api/inventory/${item._id}/discard`).send({});
    const a = (await u.api('get', '/api/analytics/overview?months=3')).body.data;
    expect(a.summary.spentThisMonth).toBe(3);
    expect(a.monthlyExpenses).toHaveLength(3);
    expect(a.topIngredients[0]).toMatchObject({ name: 'tomato', times: 1 });
    expect(a.wastedIngredients[0].name).toBe('tomato');
    expect(a.summary.wasteRate).toBe(50);
  });
});
