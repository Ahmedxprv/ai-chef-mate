const { setup, teardown, createUser, inDays } = require('./helpers');
const FoodConsumption = require('../src/models/FoodConsumption');
const Expense = require('../src/models/Expense');

beforeAll(setup);
afterAll(teardown);

describe('kitchen inventory', () => {
  let u;
  beforeAll(async () => { u = await createUser(); });

  test('create matches the catalog, sets category and logs an estimated expense', async () => {
    const res = await u.api('post', '/api/inventory').send({ name: 'Tomatoes', quantity: 4, unit: 'pc', expiryDate: inDays(2) });
    expect(res.status).toBe(201);
    expect(res.body.data.category).toBe('vegetables');
    expect(res.body.data.ingredient).toBeTruthy();
    expect(res.body.data.status).toBe('expiring_soon');
    const exp = await Expense.findOne({ ref: `inv:${res.body.data._id}` });
    expect(exp.estimated).toBe(true);
    expect(exp.amount).toBeGreaterThan(0);
  });

  test('price paid is recorded as an actual expense', async () => {
    const res = await u.api('post', '/api/inventory').send({ name: 'rice', quantity: 2, unit: 'kg', cost: 6.5 });
    const exp = await Expense.findOne({ ref: `inv:${res.body.data._id}` });
    expect(exp.amount).toBe(6.5);
    expect(exp.estimated).toBe(false);
  });

  test('list supports search, category, status filters and expiry sort', async () => {
    await u.api('post', '/api/inventory').send({ name: 'milk', quantity: 1, unit: 'l', expiryDate: inDays(-1) });
    await u.api('post', '/api/inventory').send({ name: 'eggs', quantity: 2, unit: 'pc', lowStockThreshold: 4, expiryDate: inDays(20) });
    const all = (await u.api('get', '/api/inventory')).body.data;
    expect(all[0].name).toBe('milk'); // soonest expiry first
    expect((await u.api('get', '/api/inventory?status=expired')).body.data.map((i) => i.name)).toEqual(['milk']);
    expect((await u.api('get', '/api/inventory?status=low_stock')).body.data.map((i) => i.name)).toEqual(['eggs']);
    expect((await u.api('get', '/api/inventory?search=tom')).body.data).toHaveLength(1);
    expect((await u.api('get', '/api/inventory?category=grains')).body.data.map((i) => i.name)).toEqual(['rice']);
    const summary = (await u.api('get', '/api/inventory/summary')).body.data;
    expect(summary).toMatchObject({ total: 4, expired: 1, expiringSoon: 1, lowStock: 1 });
  });

  test('update and delete', async () => {
    const item = (await u.api('post', '/api/inventory').send({ name: 'carrot', quantity: 5, unit: 'pc' })).body.data;
    const upd = await u.api('patch', `/api/inventory/${item._id}`).send({ quantity: 3, storageLocation: 'fridge', notes: 'organic' });
    expect(upd.body.data).toMatchObject({ quantity: 3, storageLocation: 'fridge', notes: 'organic' });
    expect((await u.api('delete', `/api/inventory/${item._id}`)).status).toBe(200);
    expect((await u.api('get', `/api/inventory/${item._id}`)).status).toBe(404);
  });

  test('consume deducts quantity with unit conversion and records a rescue when expiring', async () => {
    const item = (await u.api('post', '/api/inventory').send({ name: 'spinach', quantity: 1, unit: 'kg', expiryDate: inDays(1) })).body.data;
    const res = await u.api('post', `/api/inventory/${item._id}/consume`).send({ quantity: 250, unit: 'g' });
    expect(res.status).toBe(200);
    expect(res.body.data.item.quantity).toBeCloseTo(0.75);
    expect(res.body.data.entry.rescued).toBe(true);
    expect(await FoodConsumption.countDocuments({ inventoryItem: item._id, action: 'consumed' })).toBe(1);
  });

  test('consuming everything removes the item unless it is a tracked staple', async () => {
    const a = (await u.api('post', '/api/inventory').send({ name: 'apple', quantity: 2, unit: 'pc' })).body.data;
    expect((await u.api('post', `/api/inventory/${a._id}/consume`).send({})).body.data.removed).toBe(true);
    const b = (await u.api('post', '/api/inventory').send({ name: 'salt', quantity: 100, unit: 'g', lowStockThreshold: 50 })).body.data;
    const r = await u.api('post', `/api/inventory/${b._id}/consume`).send({ quantity: 100 });
    expect(r.body.data.removed).toBe(false);
    expect(r.body.data.item.status).toBe('low_stock');
  });

  test('incompatible unit conversion is rejected', async () => {
    const item = (await u.api('post', '/api/inventory').send({ name: 'mystery sauce', quantity: 3, unit: 'pc' })).body.data;
    const res = await u.api('post', `/api/inventory/${item._id}/consume`).send({ quantity: 100, unit: 'ml' });
    expect(res.status).toBe(400);
  });

  test('discarding an expired item records it as expired waste', async () => {
    const item = (await u.api('post', '/api/inventory').send({ name: 'yogurt', quantity: 500, unit: 'g', expiryDate: inDays(-2) })).body.data;
    const res = await u.api('post', `/api/inventory/${item._id}/discard`).send({ reason: 'smelled off' });
    expect(res.body.data.entry.action).toBe('expired');
    expect(res.body.data.entry.estimatedValue).toBeGreaterThan(0);
  });

  test('validation rejects bad units and negative quantities', async () => {
    const res = await u.api('post', '/api/inventory').send({ name: 'x', quantity: -2, unit: 'bucket' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.path)).toEqual(expect.arrayContaining(['quantity', 'unit']));
  });
});
