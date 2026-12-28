const { setup, teardown, createUser, fakeClient, inDays } = require('./helpers');
const llm = require('../src/services/ai/llmClient');
const Recipe = require('../src/models/Recipe');
const weekly = require('../src/services/ai/weeklyReportService');

beforeAll(setup);
afterAll(async () => { llm.__setClientForTests(null); await teardown(); });
afterEach(() => { llm.__setClientForTests(null); weekly.__clearCache(); });

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a1b70000000049454e44ae426082', 'hex');
const attach = (req) => req.attach('image', PNG, { filename: 'receipt.png', contentType: 'image/png' });

/* ------------------------------------------------------------------ */
describe('receipt scan', () => {
  const receipt = (over = {}) => ({
    is_receipt: true,
    store: 'Imtiaz Super Market',
    date: new Date().toISOString().slice(0, 10),
    currency: 'Rs',
    items: [
      { name: 'milk', original_text: 'OLPERS MILK 1L', is_food: true, quantity: 1, unit: 'l', line_total: 290 },
      { name: 'egg', original_text: 'ANDAY 12', is_food: true, quantity: 12, unit: 'pc', line_total: 350 },
      { name: 'tomato', original_text: 'TAMATAR', is_food: true, quantity: null, unit: null, line_total: null },
      { name: 'dish soap', original_text: 'LEMON MAX', is_food: false, quantity: 1, unit: 'pc', line_total: 120 },
    ],
    total: 760,
    notes: '',
    ...over,
  });

  test('reports not-configured honestly (503)', async () => {
    const u = await createUser();
    const res = await attach(u.api('post', '/api/recognition/receipt'));
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
  });

  test('reads lines with printed prices, matches the catalogue and never invents a missing price', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ currency: 'PKR', currencyRate: 280 });
    llm.__setClientForTests(fakeClient(receipt()));
    const res = await attach(u.api('post', '/api/recognition/receipt'));
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.isReceipt).toBe(true);
    expect(d.currency).toBe('PKR');
    expect(d.items).toHaveLength(4);
    const milk = d.items.find((i) => i.name === 'milk');
    expect(milk.matched).toBe(true);
    expect(milk.cost).toBe(290);
    expect(milk.detectedAs).toBe('OLPERS MILK 1L');
    const tomato = d.items.find((i) => i.name === 'tomato');
    expect(tomato.cost).toBe(null); // unreadable price stays null
    expect(tomato.quantityEstimated).toBe(true);
    expect(d.items.find((i) => i.detectedAs === 'LEMON MAX').isFood).toBe(false);
    expect(d.itemsTotal).toBe(760);
    expect(d.warnings.some((w) => /could not be read/.test(w.message))).toBe(true);
    expect(d.warnings.some((w) => /total/.test(w.message))).toBe(false); // lines match the total
  });

  test('warns when the lines do not add up or the currency differs', async () => {
    const u = await createUser(); // default currency USD
    llm.__setClientForTests(fakeClient(receipt({ total: 2000 })));
    const res = await attach(u.api('post', '/api/recognition/receipt'));
    const w = res.body.data.warnings.map((x) => x.message).join(' | ');
    expect(w).toMatch(/receipt total is 2000/);
    expect(w).toMatch(/in PKR/);
  });

  test('saving reviewed items adds inventory and real (non-estimated) spending', async () => {
    const u = await createUser();
    const items = [
      { name: 'milk', quantity: 1, unit: 'l', cost: 290, source: 'receipt', purchaseDate: new Date().toISOString() },
      { name: 'egg', quantity: 12, unit: 'pc', cost: 350, source: 'receipt' },
    ];
    const res = await u.api('post', '/api/inventory/bulk').send({ items });
    expect(res.status).toBe(201);
    const inv = await u.api('get', '/api/inventory');
    expect(inv.body.data.map((i) => i.source)).toEqual(['receipt', 'receipt']);
    const ov = await u.api('get', '/api/analytics/overview');
    const month = ov.body.data.monthlyExpenses.at(-1);
    expect(month.total).toBe(640);
    expect(month.estimated).toBe(0);
  });

  test('handles a photo that is not a receipt', async () => {
    const u = await createUser();
    llm.__setClientForTests(fakeClient({ is_receipt: false, store: '', date: null, currency: null, items: [], total: null, notes: 'A cat.' }));
    const res = await attach(u.api('post', '/api/recognition/receipt'));
    expect(res.status).toBe(200);
    expect(res.body.data.isReceipt).toBe(false);
    expect(res.body.data.items).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
describe('recipe adapter', () => {
  const adapted = (ingredients, over = {}) => ({
    summary: 'Swapped the chicken for chickpeas.',
    changes: [{ change: 'Chicken -> chickpeas', reason: 'Vegetarian protein' }],
    recipe: {
      title: 'Veggie Version',
      description: 'A vegetarian take on the original dish.',
      cuisine: 'Indian',
      meal_types: ['dinner'],
      servings: 2,
      prep_time_minutes: 10,
      cook_time_minutes: 20,
      difficulty: 'easy',
      ingredients,
      steps: ['Cook the onion until soft.', 'Add the rest and simmer.'],
      tags: ['vegetarian'],
      substitutions: [],
    },
    ...over,
  });
  const veg = [{ name: 'chickpeas', quantity: 400, unit: 'g', optional: false }, { name: 'onion', quantity: 1, unit: 'pc', optional: false }, { name: 'tomato', quantity: 2, unit: 'pc', optional: false }];
  const meaty = [{ name: 'chicken breast', quantity: 400, unit: 'g', optional: false }, { name: 'onion', quantity: 1, unit: 'pc', optional: false }];

  let recipeId;
  beforeAll(async () => {
    const r = await Recipe.findOne({ isPublic: true, 'diet.vegetarian': false }).lean();
    recipeId = String(r._id);
  });

  test('reports not-configured honestly (503)', async () => {
    const u = await createUser();
    const res = await u.api('post', `/api/recipes/${recipeId}/adapt`).send({ goal: 'vegetarian' });
    expect(res.status).toBe(503);
  });

  test('validates the goal', async () => {
    const u = await createUser();
    llm.__setClientForTests(fakeClient(adapted(veg)));
    expect((await u.api('post', `/api/recipes/${recipeId}/adapt`).send({ goal: 'spicy' })).status).toBe(400);
    expect((await u.api('post', `/api/recipes/${recipeId}/adapt`).send({ goal: 'custom' })).status).toBe(400);
  });

  test('returns an unsaved draft with changes and a before/after comparison from our own data', async () => {
    const u = await createUser();
    let prompt = '';
    llm.__setClientForTests(fakeClient((params) => { prompt = JSON.stringify(params.messages); return adapted(veg); }));
    const res = await u.api('post', `/api/recipes/${recipeId}/adapt`).send({ goal: 'vegetarian' });
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(prompt).toMatch(/Original recipe/);
    expect(d.goalLabel).toBe('Vegetarian');
    expect(d.changes).toHaveLength(1);
    expect(d.draft.tags).toContain('adapted');
    expect(d.draft.diet.vegetarian).toBe(true);
    expect(d.comparison.before.vegetarian).toBe(false);
    expect(d.comparison.after.vegetarian).toBe(true);
    expect(d.comparison.after.calories).toBeGreaterThan(0);
    const mine = await u.api('get', '/api/recipes?mine=true');
    expect(mine.body.data).toHaveLength(0); // nothing saved
  });

  test('rejects a "vegetarian" version that still contains meat', async () => {
    const u = await createUser();
    llm.__setClientForTests(fakeClient(adapted(meaty)));
    const res = await u.api('post', `/api/recipes/${recipeId}/adapt`).send({ goal: 'vegetarian' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('AI_GOAL_NOT_MET');
  });

  test('rejects a version containing an allergen', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ allergies: ['chickpeas'] });
    llm.__setClientForTests(fakeClient(adapted(veg)));
    const res = await u.api('post', `/api/recipes/${recipeId}/adapt`).send({ goal: 'healthier' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('AI_CONSTRAINT_VIOLATION');
  });
});

/* ------------------------------------------------------------------ */
describe('cooking-mode questions', () => {
  test('the assistant receives what the user is cooking and the current step', async () => {
    const u = await createUser();
    let system = '';
    llm.__setClientForTests(fakeClient((params) => { system = params.system; return 'Fold gently with a spatula.'; }));
    const res = await u.api('post', '/api/assistant/messages').send({
      message: 'What does fold mean?',
      cooking: { recipe: 'Banana Pancakes', step: 3, totalSteps: 6, stepText: 'Fold in the flour.', ingredients: ['flour 150 g', 'egg 1 pc'], servings: 2 },
    });
    expect(res.status).toBe(201);
    expect(res.body.data.reply.content).toMatch(/Fold gently/);
    expect(system).toMatch(/cooking "Banana Pancakes"/);
    expect(system).toMatch(/step 3 of 6: "Fold in the flour."/);
    expect(system).toMatch(/flour 150 g/);
  });

  test('rejects an oversized cooking context', async () => {
    const u = await createUser();
    llm.__setClientForTests(fakeClient('ok'));
    const res = await u.api('post', '/api/assistant/messages').send({ message: 'hi', cooking: { recipe: 'x', stepText: 'a'.repeat(700) } });
    expect(res.status).toBe(400);
  });
});

/* ------------------------------------------------------------------ */
describe('Urdu speech text', () => {
  test('converts Urdu script to Devanagari for a Hindi voice and stores nothing', async () => {
    const u = await createUser();
    let sent = null;
    llm.__setClientForTests(fakeClient((params) => { sent = params; return 'आप आलू और अंडे से भुर्जी बना सकते हैं।'; }));
    const res = await u.api('post', '/api/assistant/speech-text').send({ text: 'آپ آلو اور انڈے سے بھرجی بنا سکتے ہیں۔' });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ text: 'आप आलू और अंडे से भुर्जी बना सकते हैं।', script: 'devanagari' });
    expect(sent.system).toMatch(/Transliterate only/);
    expect(sent.messages[0].content).toMatch(/بھرجی/);
    expect(sent.messages[0].content).toMatch(/Devanagari/);
    const convos = await u.api('get', '/api/assistant/conversations');
    expect(convos.body.data).toHaveLength(0);
  });

  test('rejects a reply that was not converted (retries once, then 502)', async () => {
    const u = await createUser();
    let calls = 0;
    llm.__setClientForTests(fakeClient(() => { calls += 1; return 'آپ کے پاس انڈے ہیں۔'; }));
    const res = await u.api('post', '/api/assistant/speech-text').send({ text: 'آپ کے پاس انڈے ہیں۔' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('AI_INVALID_RESPONSE');
    expect(calls).toBe(2);
  });

  test('says honestly when AI is not configured, and rejects empty text', async () => {
    const u = await createUser();
    expect((await u.api('post', '/api/assistant/speech-text').send({ text: 'سلام' })).body.error.code).toBe('AI_NOT_CONFIGURED');
    llm.__setClientForTests(fakeClient('x'));
    expect((await u.api('post', '/api/assistant/speech-text').send({ text: '' })).status).toBe(400);
  });
});

/* ------------------------------------------------------------------ */
describe('weekly AI report', () => {
  const report = { headline: 'A solid week!', summary: 'You cooked and wasted little.', wins: ['Cooked at home'], watch: [], tips: [{ title: 'Use the milk', detail: 'It expires soon.' }], next_week_focus: 'Log your meals.' };

  test('facts come from the user\'s own records and need no AI', async () => {
    const u = await createUser();
    await u.api('post', '/api/inventory').send({ name: 'milk', quantity: 1, unit: 'l', cost: 2.5, expiryDate: inDays(1) });
    const res = await u.api('get', '/api/insights/weekly');
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.configured).toBe(false);
    expect(d.report).toBe(null);
    expect(d.facts.week.spent).toBe(2.5);
    expect(d.facts.inventory.expiringSoon[0].name).toBe('milk');
    expect(d.facts.hasData).toBe(true);
  });

  test('generating the report is honest when AI is not configured (503)', async () => {
    const u = await createUser();
    const res = await u.api('post', '/api/insights/weekly').send({});
    expect(res.status).toBe(503);
  });

  test('the AI only sees the computed facts, and the report is cached for the day', async () => {
    const u = await createUser();
    await u.api('post', '/api/inventory').send({ name: 'egg', quantity: 6, unit: 'pc', cost: 3 });
    let calls = 0;
    let content = '';
    llm.__setClientForTests(fakeClient((params) => { calls += 1; const c = params.messages[0].content; content = typeof c === 'string' ? c : JSON.stringify(c); return report; }));
    const first = await u.api('post', '/api/insights/weekly').send({});
    expect(first.status).toBe(200);
    expect(first.body.data.report.headline).toBe('A solid week!');
    expect(first.body.data.facts.week.spent).toBe(3);
    expect(content).toMatch(/"spent":3/);
    const again = await u.api('post', '/api/insights/weekly').send({});
    expect(again.body.data.cached).toBe(true);
    expect(calls).toBe(1);
    const get = await u.api('get', '/api/insights/weekly');
    expect(get.body.data.report.headline).toBe('A solid week!');
    await u.api('post', '/api/insights/weekly').send({ refresh: true });
    expect(calls).toBe(2);
  });
});
