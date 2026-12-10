const Anthropic = require('@anthropic-ai/sdk');
const { setup, teardown, createUser, fakeClient, inDays } = require('./helpers');
const llm = require('../src/services/ai/llmClient');

beforeAll(setup);
afterAll(async () => { llm.__setClientForTests(null); await teardown(); });
afterEach(() => llm.__setClientForTests(null));

// Minimal valid PNG (1x1)
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a1b70000000049454e44ae426082', 'hex');

describe('ingredient recognition', () => {
  let u;
  beforeAll(async () => { u = await createUser(); });

  test('reports not-configured honestly (503) instead of faking results', async () => {
    expect((await u.api('get', '/api/recognition/status')).body.data.configured).toBe(false);
    const res = await u.api('post', '/api/recognition').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('VISION_NOT_CONFIGURED');
  });

  test('rejects unsupported file types and spoofed images', async () => {
    const txt = await u.api('post', '/api/recognition').attach('image', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
    expect(txt.status).toBe(415);
    const spoof = await u.api('post', '/api/recognition').attach('image', Buffer.from('not really a png file at all'), { filename: 'a.png', contentType: 'image/png' });
    expect(spoof.status).toBe(415);
    const none = await u.api('post', '/api/recognition');
    expect(none.status).toBe(400);
  });

  test('rejects files above the size limit', async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
    const res = await u.api('post', '/api/recognition').attach('image', big, { filename: 'big.png', contentType: 'image/png' });
    expect(res.status).toBe(413);
  });

  test('maps detections to the catalog, dedupes and sorts by confidence', async () => {
    llm.__setClientForTests(fakeClient({
      is_food_image: true,
      notes: '',
      ingredients: [
        { name: 'tomatoes', confidence: 0.81, estimated_quantity: 4, unit: 'pc' },
        { name: 'red onion', confidence: 0.93, estimated_quantity: 2, unit: 'pc' },
        { name: 'tomato', confidence: 0.5, estimated_quantity: null, unit: null },
        { name: 'dragonfruit', confidence: 0.4, estimated_quantity: 1, unit: 'pc' },
      ],
    }));
    const res = await u.api('post', '/api/recognition').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    const d = res.body.data.detections;
    expect(d.map((x) => x.name)).toEqual(['onion', 'tomato', 'dragonfruit']);
    expect(d[0]).toMatchObject({ matched: true, category: 'vegetables', confidence: 0.93 });
    expect(d[2].matched).toBe(false);
    expect(d[1].suggestedExpiry).toBeTruthy();
    // confirmed detections are saved via bulk inventory create
    const save = await u.api('post', '/api/inventory/bulk').send({ items: d.slice(0, 2).map((x) => ({ name: x.name, quantity: x.quantity, unit: x.unit, expiryDate: x.suggestedExpiry, source: 'recognition' })) });
    expect(save.status).toBe(201);
    expect(save.body.data).toHaveLength(2);
  });

  test('empty result and non-food image produce clear messages', async () => {
    llm.__setClientForTests(fakeClient({ is_food_image: false, notes: 'A photo of a car', ingredients: [] }));
    const res = await u.api('post', '/api/recognition').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    expect(res.body.data.detections).toHaveLength(0);
    expect(res.body.message).toMatch(/does not appear to contain food/);
  });

  test('invalid model output is rejected by validation', async () => {
    llm.__setClientForTests(fakeClient({ is_food_image: true, notes: '', ingredients: [{ name: 'x', confidence: 7 }] }));
    const res = await u.api('post', '/api/recognition').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('AI_INVALID_RESPONSE');
  });

  test('timeouts are reported as 504', async () => {
    llm.__setClientForTests(fakeClient(() => new Anthropic.APIConnectionTimeoutError()));
    const res = await u.api('post', '/api/recognition').attach('image', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(res.status).toBe(504);
    expect(res.body.error.code).toBe('AI_TIMEOUT');
  });
});

describe('AI recipe generation validation', () => {
  const recipe = (ingredients) => ({
    title: 'Quick Tomato Eggs', description: 'Soft scrambled eggs with tomatoes.', cuisine: 'Chinese', meal_types: ['breakfast'], servings: 2,
    prep_time_minutes: 5, cook_time_minutes: 8, difficulty: 'easy', ingredients, steps: ['Beat eggs.', 'Cook tomatoes, add eggs and stir.'], tags: ['quick'], substitutions: [],
  });

  test('a valid draft gets nutrition and cost from OUR database (not the model)', async () => {
    const u = await createUser();
    await u.api('post', '/api/inventory').send({ name: 'tomato', quantity: 4, unit: 'pc', expiryDate: inDays(1) });
    llm.__setClientForTests(fakeClient(recipe([{ name: 'eggs', quantity: 4, unit: 'pc', optional: false }, { name: 'tomato', quantity: 2, unit: 'pc', optional: false }])));
    const res = await u.api('post', '/api/recipes/ai-generate').send({ mealType: 'breakfast' });
    expect(res.status).toBe(200);
    expect(res.body.data.draft.source).toBe('ai');
    expect(res.body.data.draft.nutrition.calories).toBeGreaterThan(100);
    expect(res.body.data.draft.diet.vegetarian).toBe(true);
    expect(res.body.data.analysis.usesExpiring.map((x) => x.name)).toContain('tomato');
    // save the draft
    const saved = await u.api('post', '/api/recipes').send({ ...res.body.data.draft, source: 'ai' });
    expect(saved.status).toBe(201);
  });

  test('a draft that violates an allergy is rejected even if the model ignored the instruction', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ allergies: ['egg'] });
    llm.__setClientForTests(fakeClient(recipe([{ name: 'eggs', quantity: 4, unit: 'pc', optional: false }, { name: 'tomato', quantity: 2, unit: 'pc', optional: false }])));
    const res = await u.api('post', '/api/recipes/ai-generate').send({});
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('AI_CONSTRAINT_VIOLATION');
  });

  test('a draft violating the diet is rejected', async () => {
    const u = await createUser();
    await u.api('put', '/api/preferences').send({ dietType: 'vegetarian' });
    llm.__setClientForTests(fakeClient(recipe([{ name: 'chicken breast', quantity: 300, unit: 'g', optional: false }, { name: 'tomato', quantity: 2, unit: 'pc', optional: false }])));
    expect((await u.api('post', '/api/recipes/ai-generate').send({})).status).toBe(422);
  });

  test('not configured -> 503', async () => {
    const u = await createUser();
    const res = await u.api('post', '/api/recipes/ai-generate').send({});
    expect(res.status).toBe(503);
  });
});

describe('AI cooking assistant', () => {
  test('fallback when AI is unavailable', async () => {
    const u = await createUser();
    const res = await u.api('post', '/api/assistant/messages').send({ message: 'What can I cook?' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
    expect((await u.api('get', '/api/assistant/status')).body.data.configured).toBe(false);
  });

  test('includes only the requesting user context and stores history', async () => {
    const alice = await createUser({ name: 'Alice Smith' });
    const bob = await createUser({ name: 'Bob Jones' });
    await alice.api('post', '/api/inventory').send({ name: 'saffron', quantity: 1, unit: 'g' });
    await bob.api('post', '/api/inventory').send({ name: 'paneer', quantity: 200, unit: 'g' });
    let captured;
    llm.__setClientForTests(fakeClient((params) => { captured = params; return 'Try a paneer stir-fry!'; }));
    const res = await bob.api('post', '/api/assistant/messages').send({ message: 'Dinner ideas?' });
    expect(res.status).toBe(201);
    expect(captured.system).toContain('paneer');
    expect(captured.system).not.toContain('saffron');
    expect(captured.system).not.toContain('Alice');
    const convo = (await bob.api('get', `/api/assistant/conversations/${res.body.data.conversationId}`)).body.data;
    expect(convo.messages.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect((await alice.api('get', `/api/assistant/conversations/${res.body.data.conversationId}`)).status).toBe(404);
  });
});
