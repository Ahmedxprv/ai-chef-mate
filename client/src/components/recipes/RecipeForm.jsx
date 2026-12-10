import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { Button, Input, Select, Textarea, Field, IconButton, TagInput, cx } from '../ui'
import { MEAL_OPTIONS, DIFFICULTY_OPTIONS, UNITS, toRecipePayload } from './helpers'

const blankIng = () => ({ name: '', quantity: 1, unit: 'pc', optional: false })

/** Manual recipe create / edit form. Calls onSubmit(payload) with a POST/PUT /recipes body. */
export default function RecipeForm({ initial, onSubmit, onCancel, submitText = 'Save recipe', busy }) {
  const [r, setR] = useState(() => ({
    title: '', description: '', cuisine: '', mealTypes: ['dinner'], tags: [], servings: 2, prepTime: 10, cookTime: 20, difficulty: 'easy', imageUrl: '',
    ...initial,
    ingredients: initial?.ingredients?.length ? initial.ingredients.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, optional: !!i.optional, note: i.note || '' })) : [blankIng()],
    steps: initial?.steps?.length ? [...initial.steps] : [''],
  }))
  const [errors, setErrors] = useState({})
  const set = (k, v) => setR((s) => ({ ...s, [k]: v }))
  const setIng = (i, k, v) => setR((s) => ({ ...s, ingredients: s.ingredients.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }))
  const setStep = (i, v) => setR((s) => ({ ...s, steps: s.steps.map((x, j) => (j === i ? v : x)) }))

  const validate = () => {
    const e = {}
    if (r.title.trim().length < 3) e.title = 'Give the recipe a title (3+ characters)'
    if (!r.mealTypes.length) e.mealTypes = 'Pick at least one meal type'
    const ings = r.ingredients.filter((i) => i.name.trim())
    if (!ings.length) e.ingredients = 'Add at least one ingredient'
    else if (ings.some((i) => !(Number(i.quantity) > 0))) e.ingredients = 'Every ingredient needs a quantity above 0'
    if (!r.steps.some((s) => s.trim().length >= 2)) e.steps = 'Add at least one step'
    setErrors(e)
    return !Object.keys(e).length
  }

  const submit = (ev) => {
    ev.preventDefault()
    if (!validate()) return
    onSubmit(toRecipePayload({ ...r, ingredients: r.ingredients.filter((i) => i.name.trim()), cuisine: r.cuisine.trim() || 'International' }, initial?.source === 'ai' ? 'ai' : 'user'))
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Title" required value={r.title} onChange={(e) => set('title', e.target.value)} error={errors.title} containerClass="sm:col-span-2" maxLength={120} />
        <Textarea label="Description" value={r.description} onChange={(e) => set('description', e.target.value)} containerClass="sm:col-span-2" maxLength={600} className="min-h-[70px]" />
        <Input label="Cuisine" placeholder="e.g. Italian" value={r.cuisine} onChange={(e) => set('cuisine', e.target.value)} maxLength={40} />
        <Select label="Difficulty" value={r.difficulty} onChange={(e) => set('difficulty', e.target.value)} options={DIFFICULTY_OPTIONS} />
        <Input label="Servings" type="number" min={1} max={50} value={r.servings} onChange={(e) => set('servings', e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <Input label="Prep (min)" type="number" min={0} max={1000} value={r.prepTime} onChange={(e) => set('prepTime', e.target.value)} />
          <Input label="Cook (min)" type="number" min={0} max={1000} value={r.cookTime} onChange={(e) => set('cookTime', e.target.value)} />
        </div>
        <Field label="Meal types" error={errors.mealTypes} className="sm:col-span-2">
          <div className="flex flex-wrap gap-2">
            {MEAL_OPTIONS.map((m) => {
              const on = r.mealTypes.includes(m.value)
              return (
                <button type="button" key={m.value} onClick={() => set('mealTypes', on ? r.mealTypes.filter((x) => x !== m.value) : [...r.mealTypes, m.value])}
                  className={cx('rounded-xl border px-3 py-1.5 text-sm font-medium transition', on ? 'border-brand bg-brand-soft text-brand' : 'border-line-strong text-ink-2 hover:bg-surface-2')}>{m.label}</button>
              )
            })}
          </div>
        </Field>
        <Field label="Tags" className="sm:col-span-2"><TagInput value={r.tags} onChange={(v) => set('tags', v.slice(0, 10))} placeholder="quick, budget, high-protein…" /></Field>
      </div>

      <Field label="Ingredients" error={errors.ingredients} hint="Names are matched to the food database for nutrition and cost; unmatched items are flagged.">
        <div className="space-y-2">
          {r.ingredients.map((ing, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2/40 p-2 sm:flex-nowrap">
              <input aria-label="Ingredient name" placeholder="Ingredient" value={ing.name} onChange={(e) => setIng(i, 'name', e.target.value)} maxLength={60}
                className="h-9 min-w-0 flex-1 basis-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none focus:border-brand sm:basis-auto" />
              <input aria-label="Quantity" type="number" step="any" min={0} value={ing.quantity} onChange={(e) => setIng(i, 'quantity', e.target.value)}
                className="h-9 w-20 rounded-lg border border-line-strong bg-surface px-2 text-sm outline-none focus:border-brand" />
              <select aria-label="Unit" value={ing.unit} onChange={(e) => setIng(i, 'unit', e.target.value)} className="h-9 rounded-lg border border-line-strong bg-surface px-2 text-sm outline-none focus:border-brand">
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
              <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" checked={ing.optional} onChange={(e) => setIng(i, 'optional', e.target.checked)} className="accent-[var(--brand)]" />optional</label>
              <IconButton type="button" size="sm" icon={Trash2} label="Remove ingredient" onClick={() => set('ingredients', r.ingredients.filter((_, j) => j !== i))} disabled={r.ingredients.length === 1} />
            </div>
          ))}
          <Button type="button" variant="ghost" size="sm" icon={Plus} onClick={() => set('ingredients', [...r.ingredients, blankIng()])} disabled={r.ingredients.length >= 40}>Add ingredient</Button>
        </div>
      </Field>

      <Field label="Steps" error={errors.steps}>
        <div className="space-y-2">
          {r.steps.map((s, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className="mt-2 grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand">{i + 1}</span>
              <textarea aria-label={`Step ${i + 1}`} value={s} onChange={(e) => setStep(i, e.target.value)} maxLength={1000} rows={2}
                className="min-h-[60px] flex-1 rounded-xl border border-line-strong bg-surface px-3 py-2 text-sm outline-none focus:border-brand" />
              <IconButton type="button" size="sm" icon={Trash2} label="Remove step" onClick={() => set('steps', r.steps.filter((_, j) => j !== i))} disabled={r.steps.length === 1} />
            </div>
          ))}
          <Button type="button" variant="ghost" size="sm" icon={Plus} onClick={() => set('steps', [...r.steps, ''])} disabled={r.steps.length >= 30}>Add step</Button>
        </div>
      </Field>

      <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
        {onCancel && <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>}
        <Button type="submit" loading={busy}>{submitText}</Button>
      </div>
    </form>
  )
}
