const { setup, teardown, createUser, inDays } = require('./helpers');

beforeAll(setup);
afterAll(teardown);

describe('user data isolation', () => {
  let alice;
  let bob;
  const ids = {};

  beforeAll(async () => {
    alice = await createUser({ name: 'Alice' });
    bob = await createUser({ name: 'Bob' });
    ids.item = (await alice.api('post', '/api/inventory').send({ name: 'milk', quantity: 1, unit: 'l', expiryDate: inDays(5) })).body.data._id;
    ids.plan = (await alice.api('post', '/api/meal-plans/generate').send({ type: 'daily' })).body.data._id;
    ids.list = (await alice.api('post', '/api/grocery-lists').send({ name: 'Alice list', items: [{ name: 'apple', quantity: 3, unit: 'pc' }] })).body.data._id;
    ids.recipe = (await alice.api('post', '/api/recipes').send({ title: 'Alice Secret Soup', mealTypes: ['dinner'], servings: 2, prepTime: 5, cookTime: 10, difficulty: 'easy', ingredients: [{ name: 'tomato', quantity: 3, unit: 'pc' }], steps: ['Cook it'] })).body.data.recipe._id;
    ids.nutrition = (await alice.api('post', '/api/nutrition').send({ mealType: 'lunch', name: 'Sandwich', calories: 400 })).body.data._id;
  });

  test("Bob cannot read, edit or delete Alice's inventory", async () => {
    expect((await bob.api('get', `/api/inventory/${ids.item}`)).status).toBe(404);
    expect((await bob.api('patch', `/api/inventory/${ids.item}`).send({ quantity: 99 })).status).toBe(404);
    expect((await bob.api('post', `/api/inventory/${ids.item}/consume`).send({})).status).toBe(404);
    expect((await bob.api('delete', `/api/inventory/${ids.item}`)).status).toBe(404);
    expect((await bob.api('get', '/api/inventory')).body.data).toHaveLength(0);
    expect((await alice.api('get', `/api/inventory/${ids.item}`)).body.data.quantity).toBe(1);
  });

  test("Bob cannot access Alice's meal plan, grocery list, private recipe or food log", async () => {
    expect((await bob.api('get', `/api/meal-plans/${ids.plan}`)).status).toBe(404);
    expect((await bob.api('delete', `/api/meal-plans/${ids.plan}`)).status).toBe(404);
    expect((await bob.api('get', `/api/grocery-lists/${ids.list}`)).status).toBe(404);
    expect((await bob.api('get', `/api/recipes/${ids.recipe}`)).status).toBe(404);
    expect((await bob.api('delete', `/api/recipes/${ids.recipe}`)).status).toBe(404);
    expect((await bob.api('delete', `/api/nutrition/${ids.nutrition}`)).status).toBe(404);
    const search = await bob.api('get', '/api/recipes?search=Secret');
    expect(search.body.data.find((r) => r._id === ids.recipe)).toBeUndefined();
  });

  test('dashboards are computed per user', async () => {
    const a = (await alice.api('get', '/api/dashboard')).body.data;
    const b = (await bob.api('get', '/api/dashboard')).body.data;
    expect(a.stats.totalIngredients).toBe(1);
    expect(b.stats.totalIngredients).toBe(0);
    expect(b.isNewUser).toBe(true);
  });

  test('invalid ids return 400, not a server error', async () => {
    expect((await bob.api('get', '/api/inventory/not-an-id')).status).toBe(400);
  });
});
