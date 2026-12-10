import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Sparkles, Wand2, Clock, Users, AlertTriangle, Save, X, PenLine, ChefHat, CircleDashed, CircleCheck, ShieldAlert } from 'lucide-react'
import { get, post, apiError, isAiUnavailable } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Button, Card, Input, Select, Textarea, Toggle, Badge, PageHeader, AiUnavailable, AiBadge, Spinner, cx } from '../../components/ui'
import { EstimateNote } from '../../components/shared'
import RecipeForm from '../../components/recipes/RecipeForm'
import { MEAL_OPTIONS, toRecipePayload } from '../../components/recipes/helpers'
import { money, qty, minutes, expiryLabel } from '../../utils/format'

function DraftView({ result, currency, onSave, onDiscard, saving }) {
  const { draft: d, analysis: a, warnings } = result
  const missing = new Set((a?.missing || []).map((m) => m.name))
  return (
    <Card className="overflow-hidden">
      <div className="border-b border-line bg-brand-soft/50 p-5">
        <div className="flex flex-wrap items-center gap-2"><AiBadge>AI draft</AiBadge><span className="text-xs text-muted">Review before saving - AI can make mistakes. It was re-checked against your diet and allergies.</span></div>
        <h2 className="mt-2 font-display text-2xl text-ink">{d.title}</h2>
        {d.description && <p className="mt-1 text-sm text-ink-2">{d.description}</p>}
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
          <span>{d.cuisine}</span>
          <span className="inline-flex items-center gap-1"><Clock className="size-4" />{minutes((d.prepTime || 0) + (d.cookTime || 0))}</span>
          <span className="inline-flex items-center gap-1"><Users className="size-4" />{d.servings} servings</span>
          <span className="capitalize">{d.difficulty}</span>
          {d.nutrition?.calories > 0 && <span>{Math.round(d.nutrition.calories)} kcal / serving (est.)</span>}
        </div>
      </div>
      <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,320px)_1fr]">
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">Ingredients</h3>
          <ul className="divide-y divide-line text-sm">
            {d.ingredients.map((i, k) => (
              <li key={k} className="flex items-center gap-2 py-2">
                {missing.has(i.name) ? <CircleDashed className="size-4 shrink-0 text-warm" aria-label="Missing" /> : <CircleCheck className="size-4 shrink-0 text-good" aria-label="In your kitchen" />}
                <span className="flex-1 capitalize text-ink">{i.name}{i.optional && <span className="text-xs text-muted"> (optional)</span>}</span>
                <span className="tabular-nums text-muted">{qty(i.quantity, i.unit)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 rounded-xl bg-surface-2 p-3 text-sm">
            <div className="flex justify-between"><span className="text-muted">In your kitchen</span><span className="font-semibold tabular-nums">{Math.round((a?.pantryMatch || 0) * 100)}%</span></div>
            <div className="mt-1 flex justify-between"><span className="text-muted">Cost of missing items</span><span className="font-semibold tabular-nums">{money(a?.estimatedCost || 0, currency)}</span></div>
            <EstimateNote className="mt-1 block">Estimated from your price database</EstimateNote>
          </div>
          {a?.usesExpiring?.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{a.usesExpiring.map((u) => <Badge key={u.name} tone="warning" icon={Clock}>{u.name}</Badge>)}</div>}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-semibold text-ink">Method</h3>
          <ol className="space-y-2">{d.steps.map((s, k) => <li key={k} className="flex gap-3 text-sm text-ink-2"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand">{k + 1}</span>{s}</li>)}</ol>
          {d.substitutions?.length > 0 && (
            <div className="mt-4"><h3 className="mb-1 text-sm font-semibold text-ink">Substitutions</h3>
              <ul className="text-sm text-muted">{d.substitutions.map((s) => <li key={s.ingredient}><span className="capitalize text-ink-2">{s.ingredient}</span>: {s.alternatives.join(', ')}</li>)}</ul>
            </div>
          )}
        </div>
      </div>
      {warnings?.length > 0 && <div className="mx-5 mb-5 space-y-1">{warnings.map((w) => <p key={w} className="flex gap-2 rounded-xl bg-warning-soft/70 px-3 py-2 text-sm text-ink-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />{w}</p>)}</div>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-line p-4">
        <Button variant="secondary" icon={X} onClick={onDiscard}>Discard</Button>
        <Button icon={Save} loading={saving} onClick={onSave}>Save to my recipes</Button>
      </div>
    </Card>
  )
}

export default function RecipeGenerator() {
  const navigate = useNavigate()
  const { currency } = useAuth()
  const status = useApi(() => get('/assistant/status'), [])
  const inv = useApi(() => get('/inventory', { limit: 100, sort: 'expiry' }), [])
  const [form, setForm] = useState({ ingredients: [], prioritiseExpiring: true, useInventory: true, mealType: 'dinner', cuisine: '', maxTime: '', servings: 2, notes: '' })
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)
  const [err, setErr] = useState(null)
  const [manual, setManual] = useState(false)
  const configured = status.data?.configured
  const usable = (inv.data || []).filter((i) => i.status !== 'expired' && i.quantity > 0)

  const toggleIng = (name) => setForm((f) => ({ ...f, ingredients: f.ingredients.includes(name) ? f.ingredients.filter((x) => x !== name) : f.ingredients.length >= 15 ? f.ingredients : [...f.ingredients, name] }))

  const generate = async (e) => {
    e?.preventDefault()
    setBusy('gen'); setErr(null); setResult(null)
    try {
      const body = {
        mealType: form.mealType, servings: Number(form.servings) || 2, prioritiseExpiring: form.prioritiseExpiring, useInventory: form.useInventory,
        ...(form.ingredients.length ? { ingredients: form.ingredients } : {}), ...(form.cuisine.trim() ? { cuisine: form.cuisine.trim() } : {}),
        ...(form.maxTime ? { maxTime: Number(form.maxTime) } : {}), ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
      }
      const { data } = await post('/recipes/ai-generate', body)
      setResult(data)
    } catch (ex) {
      const info = apiError(ex)
      setErr({ ...info, unavailable: isAiUnavailable(ex) })
      if (!isAiUnavailable(ex) && info.code !== 'AI_CONSTRAINT_VIOLATION') toast.error(info.message)
    } finally { setBusy('') }
  }

  const save = async (payload) => {
    setBusy('save')
    try {
      const { data } = await post('/recipes', payload)
      data.warnings?.forEach((w) => toast.warning(w))
      toast.success('Recipe saved')
      navigate(`/app/recipes/${data.recipe._id}`)
    } catch (ex) { toast.error(apiError(ex).message) } finally { setBusy('') }
  }

  const aiOff = status.data && !configured
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Recipes" title="Create a recipe" description="Let the AI chef build a recipe around your kitchen, or write your own."
        actions={<Button variant={manual ? 'soft' : 'secondary'} icon={PenLine} onClick={() => setManual(!manual)}>{manual ? 'Back to AI generator' : 'Write it myself'}</Button>} />

      {manual ? (
        <Card className="p-5 sm:p-6"><RecipeForm onSubmit={save} onCancel={() => setManual(false)} busy={busy === 'save'} /></Card>
      ) : (
        <>
          {status.loading ? <div className="grid place-items-center py-10"><Spinner /></div> : (aiOff || err?.unavailable) && (
            <AiUnavailable title="AI recipe generation is not configured" message={err?.unavailable ? err.message : undefined}>
              <Button size="sm" icon={PenLine} onClick={() => setManual(true)}>Write a recipe manually</Button>
              <Link to="/app/recipes"><Button size="sm" variant="secondary" icon={ChefHat}>See recommendations</Button></Link>
            </AiUnavailable>
          )}

          {!result && (
            <form onSubmit={generate} className={cx('grid gap-6 lg:grid-cols-[1fr_360px]', aiOff && 'pointer-events-none opacity-50')} aria-disabled={aiOff}>
              <Card className="p-5">
                <h2 className="text-[15px] font-semibold text-ink">Ingredients to use</h2>
                <p className="mt-0.5 text-sm text-muted">Pick up to 15 from your kitchen, or leave empty to let the AI choose from everything you have.</p>
                {inv.loading ? <div className="grid place-items-center py-8"><Spinner /></div> : !usable.length ? (
                  <p className="mt-4 rounded-xl bg-surface-2 p-4 text-sm text-muted">Your kitchen is empty. <Link to="/app/inventory" className="font-medium text-brand">Add ingredients</Link> or describe what you want in the notes.</p>
                ) : (
                  <div className="mt-4 flex max-h-80 flex-wrap gap-2 overflow-y-auto scrollbar-thin">
                    {usable.map((i) => {
                      const on = form.ingredients.includes(i.name)
                      return (
                        <button type="button" key={i._id} onClick={() => toggleIng(i.name)} aria-pressed={on} title={expiryLabel(i.daysLeft)}
                          className={cx('inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm capitalize transition', on ? 'border-brand bg-brand-soft text-brand' : 'border-line-strong text-ink-2 hover:bg-surface-2')}>
                          {i.name}{i.status === 'expiring_soon' && <Clock className="size-3.5 text-warning" aria-label="expiring soon" />}
                        </button>
                      )
                    })}
                  </div>
                )}
                <div className="mt-5 flex flex-wrap gap-6 border-t border-line pt-4">
                  <Toggle checked={form.prioritiseExpiring} onChange={(v) => setForm({ ...form, prioritiseExpiring: v })} label="Prioritise expiring items" />
                  <Toggle checked={form.useInventory} onChange={(v) => setForm({ ...form, useInventory: v })} label="Prefer what's in my kitchen" />
                </div>
              </Card>
              <Card className="space-y-4 p-5">
                <Select label="Meal" value={form.mealType} onChange={(e) => setForm({ ...form, mealType: e.target.value })} options={MEAL_OPTIONS} />
                <Input label="Cuisine (optional)" placeholder="e.g. Thai" value={form.cuisine} onChange={(e) => setForm({ ...form, cuisine: e.target.value })} maxLength={40} />
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Max time (min)" type="number" min={5} max={600} value={form.maxTime} onChange={(e) => setForm({ ...form, maxTime: e.target.value })} />
                  <Input label="Servings" type="number" min={1} max={12} value={form.servings} onChange={(e) => setForm({ ...form, servings: e.target.value })} />
                </div>
                <Textarea label="Notes (optional)" placeholder="e.g. something spicy and high in protein" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={300} />
                <p className="text-xs text-muted">Your diet, allergies and dislikes from Settings are always applied and re-checked after generation.</p>
                <Button type="submit" size="lg" className="w-full" icon={Wand2} loading={busy === 'gen'} disabled={aiOff}>Generate recipe</Button>
              </Card>
            </form>
          )}

          {busy === 'gen' && <div className="flex items-center justify-center gap-3 py-6 text-sm text-muted"><Sparkles className="size-5 animate-pulse text-brand" />The AI chef is writing your recipe… this can take up to a minute.</div>}

          {err?.code === 'AI_CONSTRAINT_VIOLATION' && (
            <div className="flex flex-wrap items-start gap-3 rounded-2xl border border-critical/30 bg-critical-soft/60 p-4">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-critical" />
              <div className="flex-1 text-sm"><p className="font-semibold text-ink">Recipe blocked for your safety</p><p className="mt-0.5 text-ink-2">{err.message}</p></div>
              <Button size="sm" variant="secondary" onClick={generate} loading={busy === 'gen'}>Try again</Button>
            </div>
          )}

          {result && <DraftView result={result} currency={currency} saving={busy === 'save'} onDiscard={() => setResult(null)} onSave={() => save(toRecipePayload(result.draft, 'ai'))} />}
        </>
      )}
    </div>
  )
}
