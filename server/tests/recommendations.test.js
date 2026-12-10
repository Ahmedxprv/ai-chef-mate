const { setup, teardown, createUser, inDays } = require('./helpers');
const Recipe = require('../src/models/Recipe');

beforeAll(setup);
afterAll(teardown);

const titles = (res) => res.body.data.map((r) => r.recipe?.title || r.title);

describe('recipe recommendations', () => {
  test('peanut allergy excludes recipes containing peanut butter everywhere', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ allergies: ['peanuts'] });
    const recs = await u.api('get', '/api/recipes/recommendations?limit=50');
    expect(titles(recs)).not.toContain('Peanut Butter Banana Oats');
    const list = await u.api('get', '/api/recipes?limit=60');
    expect(titles(list)).not.toContain('Peanut Butter Banana Oats');
    expect(list.body.meta.hiddenByPreferences).toBeGreaterThan(0);
  });

  test('allergen codes cover derived ingredients (dairy excludes cheese, milk, butter dishes)', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ allergies: ['dairy'] });
    const recs = await u.api('get', '/api/recipes/recommendations?limit=50');
    const ids = recs.body.data.map((r) => r.recipe._id);
    const recipes = await Recipe.find({ _id: { $in: ids } }).lean();
    recipes.forEach((r) => expect(r.allergens).not.toContain('dairy'));
    expect(titles(recs)).not.toContain('Butter Chicken');
  });

  test('vegan diet only returns vegan recipes', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ dietType: 'vegan' });
    const recs = await u.api('get', '/api/recipes/recommendations?limit=50');
    expect(recs.body.data.length).toBeGreaterThan(3);
    recs.body.data.forEach((r) => expect(r.recipe.diet.vegan).toBe(true));
  });

  test('disliked ingredients are excluded', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ dislikedIngredients: ['mushrooms'] });
    const recs = await u.api('get', '/api/recipes/recommendations?limit=50');
    expect(titles(recs)).not.toContain('Creamy Mushroom Risotto');
  });

  test('recipes using available and expiring ingredients rank higher, with explanations', async () => {
    const u = await createUser();
    for (const [name, quantity, unit, d] of [['red lentils', 500, 'g', 200], ['onion', 3, 'pc', 20], ['tomato', 3, 'pc', 1], ['garlic', 10, 'clove', 30], ['ginger', 50, 'g', 10], ['turmeric', 50, 'g', 300], ['cumin', 50, 'g', 300], ['vegetable oil', 500, 'ml', 300], ['rice', 1, 'kg', 300]]) {
      await u.api('post', '/api/inventory').send({ name, quantity, unit, expiryDate: inDays(d) });
    }
    const recs = await u.api('get', '/api/recipes/recommendations?mealType=dinner&limit=5');
    const top = recs.body.data[0];
    expect(top.recipe.title).toBe('Red Lentil Dal');
    expect(top.pantryMatch).toBe(1);
    expect(top.estimatedCost).toBe(0);
    expect(top.reasons.join(' ')).toMatch(/every ingredient|kitchen/i);
    expect(top.usesExpiring.map((x) => x.name)).toContain('tomato');

    const exp = await u.api('get', '/api/recipes/expiring');
    expect(exp.body.data.expiring.map((i) => i.name)).toEqual(['tomato']);
    exp.body.data.recipes.forEach((r) => expect(r.usesExpiring.length).toBeGreaterThan(0));
  });

  test('expired items are never counted as available', async () => {
    const u = await createUser();
    await u.api('post', '/api/inventory').send({ name: 'avocado', quantity: 5, unit: 'pc', expiryDate: inDays(-1) });
    const recs = await u.api('get', '/api/recipes/recommendations?limit=50');
    const smash = recs.body.data.find((r) => r.recipe.title === 'Classic Avocado Smash');
    expect(smash.missing.map((m) => m.name)).toContain('avocado');
    expect(smash.usesExpiring).toHaveLength(0);
  });

  test('rejected recipes are penalised and favourites are explained from stored data', async () => {
    const u = await createUser();
    const base = (await u.api('get', '/api/recipes/recommendations?mealType=breakfast&limit=50')).body.data;
    const target = base[0];
    await u.api('post', `/api/recipes/${target.recipe._id}/reject`);
    const after = (await u.api('get', '/api/recipes/recommendations?mealType=breakfast&limit=50')).body.data;
    expect(after.find((r) => r.recipe._id === target.recipe._id).score).toBeLessThan(target.score);

    const fav = base[3];
    await u.api('post', `/api/recipes/${fav.recipe._id}/favourite`);
    const afterFav = (await u.api('get', '/api/recipes/recommendations?mealType=breakfast&limit=50')).body.data.find((r) => r.recipe._id === fav.recipe._id);
    expect(afterFav.score).toBeGreaterThan(fav.score);
    expect(afterFav.reasons).toContain('One of your favourites');
    // no learned-preference claims for a user without history
    const fresh = await createUser();
    const freshRecs = (await fresh.api('get', '/api/recipes/recommendations?limit=50')).body.data;
    freshRecs.forEach((r) => r.reasons.forEach((reason) => expect(reason).not.toMatch(/favourite|You rated|often enjoy/)));
  });

  test('recipe detail shows missing ingredients and substitutions; rating updates the average', async () => {
    const u = await createUser();
    const recipe = await Recipe.findOne({ title: 'Fluffy Banana Pancakes' });
    const detail = (await u.api('get', `/api/recipes/${recipe._id}`)).body.data;
    expect(detail.analysis.missing.length).toBeGreaterThan(0);
    expect(detail.substitutions.find((s) => s.ingredient === 'eggs')).toBeTruthy();
    expect(detail.recipe.nutrition.calories).toBeGreaterThan(0);
    const r = await u.api('post', `/api/recipes/${recipe._id}/rate`).send({ rating: 4, review: 'Nice' });
    expect(r.body.data).toMatchObject({ ratingAvg: 4, ratingCount: 1 });
  });

  test('cooking a recipe deducts inventory and logs nutrition', async () => {
    const u = await createUser();
    const eggs = (await u.api('post', '/api/inventory').send({ name: 'eggs', quantity: 6, unit: 'pc', expiryDate: inDays(10) })).body.data;
    const recipe = await Recipe.findOne({ title: 'Spiced Egg Toast' });
    const res = await u.api('post', `/api/recipes/${recipe._id}/cook`).send({ servings: 1, mealType: 'breakfast' });
    expect(res.status).toBe(200);
    expect(res.body.data.deducted.find((d) => d.name === 'eggs').quantity).toBe(2);
    expect((await u.api('get', `/api/inventory/${eggs._id}`)).body.data.quantity).toBe(4);
    const daily = (await u.api('get', '/api/nutrition/daily')).body.data;
    expect(daily.totals.calories).toBe(recipe.nutrition.calories);
  });
});
