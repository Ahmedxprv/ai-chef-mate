const { setup, teardown, createUser, inDays } = require('./helpers');
const Notification = require('../src/models/Notification');
const InventoryItem = require('../src/models/InventoryItem');

beforeAll(setup);
afterAll(teardown);

describe('meal planner, budget and grocery list', () => {
  test('weekly plan has 7 days x configured slots, costs add up, no allergy conflicts', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ mealsPerDay: 3, includeSnacks: true, allergies: ['fish', 'shellfish'], weeklyBudget: 200, dailyBudget: 30 });
    const res = await u.api('post', '/api/meal-plans/generate').send({ type: 'weekly' });
    expect(res.status).toBe(201);
    const plan = res.body.data;
    expect(plan.days).toHaveLength(7);
    plan.days.forEach((d) => expect(d.meals.map((m) => m.mealType)).toEqual(['breakfast', 'lunch', 'dinner', 'snack']));
    const sumDays = plan.days.reduce((a, d) => a + d.totalCost, 0);
    expect(plan.totalCost).toBeCloseTo(sumDays, 1);
    plan.days.forEach((d) => expect(d.totalCost).toBeCloseTo(d.meals.reduce((a, m) => a + m.estimatedCost, 0), 1));
    const titles = plan.days.flatMap((d) => d.meals.map((m) => m.recipe.title));
    ['Lemon Garlic Salmon', 'Garlic Shrimp Paella', 'Thai Coconut Fish Curry', 'Salmon Power Bowl'].forEach((t) => expect(titles).not.toContain(t));
    // variety: no recipe repeated on consecutive days for the same slot
    for (let i = 1; i < 7; i += 1) expect(plan.days[i].meals[2].recipe._id).not.toBe(plan.days[i - 1].meals[2].recipe._id);
  });

  test('tiny budget produces an over-budget warning and a budget notification', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ dailyBudget: 1, weeklyBudget: 5 });
    const plan = (await u.api('post', '/api/meal-plans/generate').send({ type: 'weekly' })).body.data;
    expect(plan.totalCost).toBeGreaterThan(5);
    expect(plan.warnings.join(' ')).toMatch(/exceeds your weekly budget/);
    expect(await Notification.countDocuments({ user: u.user._id, type: 'budget' })).toBe(1);
  });

  test('daily plan respects mealsPerDay=2 and prioritises cheaper meals under a low budget', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ mealsPerDay: 2, dailyBudget: 4 });
    const low = (await u.api('post', '/api/meal-plans/generate').send({ type: 'daily' })).body.data;
    expect(low.days[0].meals.map((m) => m.mealType)).toEqual(['lunch', 'dinner']);
    await u.api('put', '/api/preferences').send({ dailyBudget: 100 });
    const high = (await u.api('post', '/api/meal-plans/generate').send({ type: 'daily' })).body.data;
    expect(low.totalCost).toBeLessThanOrEqual(high.totalCost + 0.01);
  });

  test('replace a single meal keeps the rest of the plan; alternatives can be cheaper-only', async () => {
    const u = await createUser();
    const plan = (await u.api('post', '/api/meal-plans/generate').send({ type: 'weekly' })).body.data;
    const meal = plan.days[2].meals[1];
    const others = plan.days.map((d, i) => d.meals.map((m) => (i === 2 && m._id === meal._id ? null : m.recipe._id)));
    const res = await u.api('post', `/api/meal-plans/${plan._id}/meals/${meal._id}/replace`).send({});
    expect(res.status).toBe(200);
    const updated = res.body.data;
    expect(updated.days[2].meals[1].recipe._id).not.toBe(meal.recipe._id);
    updated.days.forEach((d, i) => d.meals.forEach((m, j) => { if (others[i][j]) expect(m.recipe._id).toBe(others[i][j]); }));

    const alts = (await u.api('get', `/api/meal-plans/${plan._id}/meals/${updated.days[0].meals[2]._id}/alternatives?cheaper=true`)).body.data;
    const current = updated.days[0].meals[2].estimatedCost;
    alts.forEach((a) => expect(a.estimatedCost).toBeLessThan(current));
  });

  test('grocery list excludes ingredients already in stock and groups by category', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ mealsPerDay: 2, householdSize: 2 });
    const plan = (await u.api('post', '/api/meal-plans/generate').send({ type: 'daily' })).body.data;
    const before = (await u.api('post', '/api/grocery-lists/from-plan').send({ mealPlanId: plan._id })).body.data;
    expect(before.items.length).toBeGreaterThan(0);
    // stock up on the first item in a large quantity, then regenerate the list
    const first = before.items[0];
    await u.api('post', '/api/inventory').send({ name: first.name, quantity: first.quantity * 10, unit: first.unit, expiryDate: inDays(30) });
    const after = (await u.api('post', '/api/grocery-lists/from-plan').send({ mealPlanId: plan._id })).body.data;
    expect(after.items.find((i) => i.name === first.name)).toBeUndefined();
    const cats = after.items.map((i) => i.category);
    expect(cats).toEqual([...cats].sort());
    expect(after.estimatedTotal).toBeCloseTo(after.items.reduce((a, i) => a + i.estimatedCost, 0), 1);
  });

  test('marking a grocery item purchased adds it to inventory and logs an expense; un-marking reverts', async () => {
    const u = await createUser();
    const list = (await u.api('post', '/api/grocery-lists').send({ items: [{ name: 'banana', quantity: 6, unit: 'pc' }] })).body.data;
    const item = list.items[0];
    expect(item.estimatedCost).toBeGreaterThan(0);
    const bought = await u.api('patch', `/api/grocery-lists/${list._id}/items/${item._id}`).send({ purchased: true });
    expect(bought.body.data.list.status).toBe('completed');
    expect(await InventoryItem.countDocuments({ user: u.user._id, name: 'banana' })).toBe(1);
    const un = await u.api('patch', `/api/grocery-lists/${list._id}/items/${item._id}`).send({ purchased: false });
    expect(un.body.data.list.status).toBe('active');
    expect(await InventoryItem.countDocuments({ user: u.user._id, name: 'banana' })).toBe(0);
    const dash = (await u.api('get', '/api/dashboard')).body.data;
    expect(dash.budget.spentThisWeek).toBe(0);
  });

  test('marking a planned meal cooked logs nutrition and an interaction', async () => {
    const u = await createUser();
    const plan = (await u.api('post', '/api/meal-plans/generate').send({ type: 'daily' })).body.data;
    const meal = plan.days[0].meals[0];
    const res = await u.api('patch', `/api/meal-plans/${plan._id}/meals/${meal._id}`).send({ status: 'cooked' });
    expect(res.body.data.plan.days[0].meals[0].status).toBe('cooked');
    const daily = (await u.api('get', '/api/nutrition/daily')).body.data;
    expect(daily.byMeal.find((m) => m.mealType === meal.mealType).records).toHaveLength(1);
  });
});
