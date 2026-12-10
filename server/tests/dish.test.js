const { setup, teardown, createUser, fakeClient } = require('./helpers');
const llm = require('../src/services/ai/llmClient');

beforeAll(setup);
afterAll(async () => { llm.__setClientForTests(null); await teardown(); });
afterEach(() => llm.__setClientForTests(null));

// Minimal valid PNG (1x1)
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a1b70000000049454e44ae426082', 'hex');
const attach = (req) => req.attach('image', PNG, { filename: 'dish.png', contentType: 'image/png' });

const karahi = (overrides = {}) => ({
  is_prepared_dish: true,
  dish_name: 'Chicken Karahi',
  confidence: 0.88,
  other_possibilities: ['Chicken Curry', 'Chicken Jalfrezi'],
  observations: 'Chicken pieces in a thick tomato gravy with green chilli and ginger, served in a karahi.',
  recipe: {
    title: 'Chicken Karahi',
    description: 'A fragrant tomato-based chicken curry cooked in a wok-like karahi.',
    cuisine: 'Pakistani',
    meal_types: ['lunch', 'dinner'],
    servings: 4,
    prep_time_minutes: 15,
    cook_time_minutes: 35,
    difficulty: 'medium',
    ingredients: [
      { name: 'chicken breast', quantity: 800, unit: 'g', optional: false },
      { name: 'tomato', quantity: 4, unit: 'pc', optional: false },
      { name: 'ginger', quantity: 1, unit: 'tbsp', optional: false },
      { name: 'green chili', quantity: 3, unit: 'pc', optional: false },
      { name: 'ghee', quantity: 3, unit: 'tbsp', optional: false },
      { name: 'coriander', quantity: 0.5, unit: 'bunch', optional: true },
    ],
    steps: ['Heat the ghee and brown the chicken.', 'Add tomatoes, ginger and chilli and cook down.', 'Simmer until thick and garnish.'],
    tags: ['spicy'],
    substitutions: [],
  },
  ...overrides,
});

describe('dish photo -> recipe', () => {
  test('reports not-configured honestly (503)', async () => {
    const u = await createUser();
    const res = await attach(u.api('post', '/api/recipes/from-photo'));
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
  });

  test('requires an image', async () => {
    const u = await createUser();
    llm.__setClientForTests(fakeClient(karahi()));
    const res = await u.api('post', '/api/recipes/from-photo');
    expect(res.status).toBe(400);
  });

  test('returns an unsaved draft with catalog matching, nutrition, cost and pantry analysis', async () => {
    const u = await createUser();
    llm.__setClientForTests(fakeClient(karahi()));
    const res = await attach(u.api('post', '/api/recipes/from-photo').field('servings', '4'));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.isDish).toBe(true);
    expect(d.dishName).toBe('Chicken Karahi');
    expect(d.otherPossibilities).toHaveLength(2);
    expect(d.draft.source).toBe('ai');
    expect(d.draft.tags).toContain('from-photo');
    expect(d.draft.ingredients.find((i) => i.name === 'ghee').ingredient).toBeTruthy(); // matched to catalogue
    expect(d.draft.nutrition.calories).toBeGreaterThan(0);
    expect(d.analysis.missing.length).toBeGreaterThan(0); // empty kitchen
    expect(d.analysis.pantryMatch).toBe(0);
    expect(d.warnings.filter((w) => w.type === 'diet' || w.type === 'allergy')).toHaveLength(0);
    // nothing saved
    const mine = await u.api('get', '/api/recipes?mine=true');
    expect(mine.body.data).toHaveLength(0);
  });

  test('does not reject a dish that conflicts with diet/allergies - it warns explicitly instead', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ dietType: 'vegetarian', allergies: ['dairy'] });
    llm.__setClientForTests(fakeClient(karahi()));
    const res = await attach(u.api('post', '/api/recipes/from-photo'));
    expect(res.status).toBe(200);
    const w = res.body.data.warnings;
    const diet = w.find((x) => x.type === 'diet');
    expect(diet.message).toMatch(/Not vegetarian/);
    expect(diet.message).toMatch(/chicken/);
    const allergy = w.find((x) => x.type === 'allergy');
    expect(allergy.severity).toBe('critical');
    expect(allergy.message).toMatch(/ghee/);
  });

  test('handles a photo that is not a prepared dish', async () => {
    const u = await createUser();
    llm.__setClientForTests(fakeClient({ is_prepared_dish: false, dish_name: '', confidence: 0.9, other_possibilities: [], observations: 'A laptop on a desk.', recipe: null }));
    const res = await attach(u.api('post', '/api/recipes/from-photo'));
    expect(res.status).toBe(200);
    expect(res.body.data.isDish).toBe(false);
    expect(res.body.data.draft).toBe(null);
  });

  test('clamps over-long model output instead of failing, and flags low confidence', async () => {
    const u = await createUser();
    const base = karahi({ confidence: 0.3 });
    base.recipe.steps = Array.from({ length: 20 }, (_, i) => `Step number ${i + 1} of the method.`);
    base.other_possibilities = ['a', 'b', 'c', 'd', 'e'];
    llm.__setClientForTests(fakeClient(base));
    const res = await attach(u.api('post', '/api/recipes/from-photo'));
    expect(res.status).toBe(200);
    expect(res.body.data.draft.steps).toHaveLength(15);
    expect(res.body.data.otherPossibilities).toHaveLength(3);
    expect(res.body.data.warnings.some((w) => w.type === 'uncertain')).toBe(true);
  });

  test('the draft can be saved as the user\'s own recipe', async () => {
    const u = await createUser();
    llm.__setClientForTests(fakeClient(karahi()));
    const { body } = await attach(u.api('post', '/api/recipes/from-photo'));
    const d = body.data.draft;
    const payload = {
      title: d.title, description: d.description, imageUrl: d.imageUrl || '', cuisine: d.cuisine, mealTypes: d.mealTypes, tags: d.tags,
      servings: d.servings, prepTime: d.prepTime, cookTime: d.cookTime, difficulty: d.difficulty,
      ingredients: d.ingredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, optional: i.optional })),
      steps: d.steps, substitutions: d.substitutions, source: 'ai',
    };
    const saved = await u.api('post', '/api/recipes').send(payload);
    expect(saved.status).toBe(201);
    const mine = await u.api('get', '/api/recipes?mine=true');
    expect(mine.body.data[0].title).toBe('Chicken Karahi');
  });
});
