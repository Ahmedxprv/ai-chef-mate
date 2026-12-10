import { get, post } from '../../services/api'

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack']
export const MEAL_OPTIONS = MEAL_TYPES.map((m) => ({ value: m, label: m[0].toUpperCase() + m.slice(1) }))
export const DIFFICULTY_OPTIONS = [{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]
export const UNITS = ['g', 'kg', 'mg', 'oz', 'lb', 'ml', 'l', 'cup', 'tbsp', 'tsp', 'pc', 'dozen', 'clove', 'slice', 'pack', 'bunch', 'can']
export const TIME_OPTIONS = [{ value: '', label: 'Any time' }, { value: '15', label: 'Under 15 min' }, { value: '30', label: 'Under 30 min' }, { value: '45', label: 'Under 45 min' }, { value: '60', label: 'Under 1 hour' }]

/**
 * Add ingredients to the user's most recent active grocery list (or create one).
 * items: [{ name, quantity, unit }]. Returns the list id.
 */
export async function addToGroceryList(items, listName = 'Shopping list') {
  const clean = items
    .filter((i) => i?.name)
    .map((i) => ({ name: String(i.name).toLowerCase().slice(0, 80), quantity: Math.max(0, Math.round((Number(i.quantity) || 1) * 100) / 100), unit: UNITS.includes(i.unit) ? i.unit : 'pc' }))
  if (!clean.length) return null
  const { data: lists } = await get('/grocery-lists', { status: 'active', limit: 1 })
  if (lists?.length) {
    const id = lists[0]._id
    for (const it of clean) await post(`/grocery-lists/${id}/items`, it)
    return id
  }
  const { data } = await post('/grocery-lists', { name: listName, items: clean })
  return data._id
}

/** Pick only the fields POST/PUT /recipes accepts from a recipe or AI draft. */
export function toRecipePayload(r, source) {
  return {
    title: r.title,
    description: r.description || '',
    imageUrl: r.imageUrl || '',
    cuisine: r.cuisine || 'International',
    mealTypes: r.mealTypes?.length ? r.mealTypes : ['dinner'],
    tags: (r.tags || []).slice(0, 10),
    servings: Number(r.servings) || 2,
    prepTime: Number(r.prepTime) || 0,
    cookTime: Number(r.cookTime) || 0,
    difficulty: r.difficulty || 'easy',
    ingredients: (r.ingredients || []).map((i) => ({ name: i.name, quantity: Number(i.quantity), unit: i.unit, optional: !!i.optional, ...(i.note ? { note: i.note } : {}) })),
    steps: (r.steps || []).filter((s) => s && s.trim().length >= 2),
    substitutions: (r.substitutions || []).map((s) => ({ ingredient: s.ingredient, alternatives: (s.alternatives || []).slice(0, 5) })).slice(0, 10),
    source: source || (r.source === 'ai' ? 'ai' : 'user'),
  }
}
