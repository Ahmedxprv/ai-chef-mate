import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Leaf, Sprout, PiggyBank, HeartPulse, Refrigerator, Zap, Languages, PenLine, Sparkles, ArrowRight, AlertTriangle, Save, RotateCcw, Check } from 'lucide-react'
import { post, apiError, isAiUnavailable } from '../../services/api'
import { AiBadge, AiUnavailable, Button, Modal, Spinner, Textarea, cx } from '../ui'
import { toRecipePayload } from './helpers'
import { money, qty } from '../../utils/format'

const ADAPT_GOALS = [
  { value: 'vegetarian', label: 'Vegetarian', hint: 'No meat or fish', icon: Leaf },
  { value: 'vegan', label: 'Vegan', hint: 'Fully plant-based', icon: Sprout },
  { value: 'cheaper', label: 'Cheaper', hint: 'Budget-friendly swaps', icon: PiggyBank },
  { value: 'healthier', label: 'Healthier', hint: 'Less oil & sugar, more veg', icon: HeartPulse },
  { value: 'pantry', label: 'Use my kitchen', hint: 'What I already have', icon: Refrigerator },
  { value: 'quicker', label: 'Quicker', hint: 'About half the time', icon: Zap },
  { value: 'roman_urdu', label: 'Roman Urdu', hint: 'Steps in Roman Urdu', icon: Languages },
  { value: 'custom', label: 'My own request', hint: 'Describe the change', icon: PenLine },
]

/** One before -> after row; `better` decides the colour (lower cost is better, more protein is better...). */
function Row({ label, before, after, better }) {
  const changed = before !== after
  return (
    <div className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 py-1.5 text-sm">
      <span className="text-muted">{label}</span>
      <span className="tabular-nums text-ink-2">{before}</span>
      <ArrowRight className="size-3.5 text-muted" />
      <span className={cx('tabular-nums font-semibold', !changed ? 'text-ink-2' : better ? 'text-good' : 'text-warm')}>{after}</span>
    </div>
  )
}

export default function AdaptRecipe({ open, onClose, recipe, initialGoal }) {
  const navigate = useNavigate()
  const [goal, setGoal] = useState(initialGoal || 'vegetarian')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)

  const run = async () => {
    if (goal === 'custom' && !note.trim()) return toast.error('Describe how you want the recipe changed')
    setBusy(true); setError(null); setResult(null)
    try {
      const { data } = await post(`/recipes/${recipe._id}/adapt`, { goal, ...(note.trim() ? { note: note.trim() } : {}) })
      setResult(data)
    } catch (err) {
      setError({ ...apiError(err), unavailable: isAiUnavailable(err) })
    } finally { setBusy(false) }
  }

  const save = async () => {
    setSaving(true)
    try {
      const { data } = await post('/recipes', toRecipePayload(result.draft, 'ai'))
      toast.success('Saved to your recipes')
      onClose()
      navigate(`/app/recipes/${data.recipe._id}`)
    } catch (err) { toast.error(apiError(err).message) } finally { setSaving(false) }
  }

  const close = () => { if (!busy) { onClose(); setResult(null); setError(null) } }
  const b = result?.comparison.before
  const a = result?.comparison.after
  const cur = result?.currency

  return (
    <Modal open={open} onClose={close} size="lg" title={result ? result.draft.title : 'Adapt with AI'}
      description={result ? result.summary : `Rewrite "${recipe.title}" for a goal. You review the new version before anything is saved.`}
      footer={result ? (
        <>
          <Button variant="secondary" icon={RotateCcw} onClick={() => setResult(null)} disabled={saving}>Try another</Button>
          <Button icon={Save} loading={saving} onClick={save}>Save as my recipe</Button>
        </>
      ) : (
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>Cancel</Button>
          <Button icon={Sparkles} loading={busy} onClick={run}>Adapt recipe</Button>
        </>
      )}>
      {busy ? (
        <div className="grid place-items-center gap-3 py-12 text-center">
          <Spinner className="size-7" />
          <p className="text-sm text-muted">The AI is rewriting the recipe and we&apos;re checking it against your diet, allergies, prices and nutrition data… usually 10–30 seconds.</p>
        </div>
      ) : result ? (
        <div className="space-y-5">
          {result.warnings.length > 0 && (
            <div className="space-y-2">{result.warnings.map((w) => <div key={w} className="flex items-start gap-2 rounded-xl bg-warning-soft/70 px-3 py-2 text-sm text-ink-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />{w}</div>)}</div>
          )}

          <div>
            <h3 className="mb-2 text-sm font-semibold text-ink">What changed</h3>
            <ul className="space-y-1.5">
              {result.changes.map((c) => (
                <li key={c.change} className="flex gap-2 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-good" /><span><span className="font-medium text-ink">{c.change}</span>{c.reason && <span className="text-muted"> - {c.reason}</span>}</span></li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-surface-2 p-4">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Before → after <span className="font-normal text-muted">({recipe.servings} servings)</span></h3>
              <span className="text-[11px] text-muted">Calculated from our price & nutrition data</span>
            </div>
            <div className="divide-y divide-line">
              <Row label="Full recipe cost" before={b.costComplete ? money(b.fullCost, cur) : `~${money(b.fullCost, cur)}`} after={a.costComplete ? money(a.fullCost, cur) : `~${money(a.fullCost, cur)}`} better={a.fullCost < b.fullCost} />
              <Row label="To buy (not in your kitchen)" before={money(b.toBuyCost, cur)} after={money(a.toBuyCost, cur)} better={a.toBuyCost < b.toBuyCost} />
              <Row label="Calories / serving" before={`${b.calories} kcal`} after={`${a.calories} kcal`} better={a.calories < b.calories} />
              <Row label="Protein / serving" before={`${b.protein} g`} after={`${a.protein} g`} better={a.protein > b.protein} />
              <Row label="Total time" before={`${b.totalTime} min`} after={`${a.totalTime} min`} better={a.totalTime < b.totalTime} />
              <Row label="In your kitchen" before={`${Math.round(b.pantryMatch * 100)}%`} after={`${Math.round(a.pantryMatch * 100)}%`} better={a.pantryMatch > b.pantryMatch} />
              <Row label="Vegetarian" before={b.vegetarian ? 'Yes' : 'No'} after={a.vegetarian ? 'Yes' : 'No'} better={a.vegetarian} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">Ingredients</h3>
              <ul className="space-y-1 text-sm">
                {result.draft.ingredients.map((i) => (
                  <li key={i.name} className="flex justify-between gap-2"><span className="capitalize text-ink-2">{i.name}{i.optional && <span className="text-xs text-muted"> (optional)</span>}</span><span className="tabular-nums text-muted">{qty(i.quantity, i.unit)}</span></li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="mb-2 text-sm font-semibold text-ink">Method</h3>
              <ol className="list-decimal space-y-1 pl-4 text-sm text-ink-2">{result.draft.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-muted"><AiBadge>AI</AiBadge>Diet, allergies, cost and nutrition are re-checked by the app, not trusted from the AI.</div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ADAPT_GOALS.map((g) => {
              const Icon = g.icon
              const on = goal === g.value
              return (
                <button key={g.value} type="button" onClick={() => setGoal(g.value)} aria-pressed={on}
                  className={cx('flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition', on ? 'border-brand bg-brand-soft' : 'border-line hover:border-line-strong')}>
                  <Icon className={cx('size-5', on ? 'text-brand' : 'text-muted')} />
                  <span className={cx('text-sm font-semibold', on ? 'text-brand' : 'text-ink')}>{g.label}</span>
                  <span className="text-[11px] leading-tight text-muted">{g.hint}</span>
                </button>
              )
            })}
          </div>
          <Textarea label={goal === 'custom' ? 'What should change?' : 'Anything else? (optional)'} rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={goal === 'custom' ? 'e.g. make it less spicy for kids, no oven' : 'e.g. keep it spicy'} />
          {error && (error.unavailable
            ? <AiUnavailable title="AI adaptation is unavailable" message={error.message} />
            : <div className="flex items-start gap-2 rounded-xl bg-critical-soft p-3 text-sm text-critical"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{error.message}</span></div>)}
        </div>
      )}
    </Modal>
  )
}
