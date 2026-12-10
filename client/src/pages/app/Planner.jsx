import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CalendarDays, RefreshCw, Trash2, ShoppingCart, Lock, Unlock, Repeat, Check, SkipForward, Undo2, AlertTriangle, Flame, Wallet, History, Plus, ThumbsDown, Info } from 'lucide-react'
import { get, post, patch, del, apiError } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Button, Card, Badge, Modal, Toggle, PageHeader, EmptyState, ErrorState, Skeleton, ProgressBar, SmartImage, Segmented, Spinner, useConfirm, cx } from '../../components/ui'
import { EstimateNote } from '../../components/shared'
import { money, fmtDate, fmtDateLong, fmtDay, MEAL_LABEL, toInputDate } from '../../utils/format'

function AlternativesModal({ open, onClose, planId, meal, currency, onReplaced }) {
  const [cheaper, setCheaper] = useState(false)
  const [busy, setBusy] = useState('')
  const alts = useApi(() => (open && meal ? get(`/meal-plans/${planId}/meals/${meal._id}/alternatives`, { cheaper: cheaper ? 'true' : undefined }) : Promise.resolve({ data: null })), [open, meal?._id, cheaper])
  const replace = async (body, key) => {
    setBusy(key)
    try {
      const { data, message } = await post(`/meal-plans/${planId}/meals/${meal._id}/replace`, body)
      toast.success(message)
      onReplaced(data)
      onClose()
    } catch (e) { toast.error(apiError(e).message) } finally { setBusy('') }
  }
  return (
    <Modal open={open} onClose={onClose} size="lg" title={`Replace ${MEAL_LABEL[meal?.mealType] || 'meal'}`} description={meal?.recipe?.title ? `Currently: ${meal.recipe.title} (~${money(meal.estimatedCost, currency)})` : undefined}
      footer={<>
        <Button variant="ghost" icon={ThumbsDown} loading={busy === 'reject'} onClick={() => replace({ reject: true }, 'reject')}>Not for me - pick another</Button>
        <Button variant="secondary" icon={Repeat} loading={busy === 'auto'} onClick={() => replace({}, 'auto')}>Pick the best alternative</Button>
      </>}>
      <div className="mb-4"><Toggle checked={cheaper} onChange={setCheaper} label="Only cheaper options" description="Lower estimated cost than the current meal" /></div>
      {alts.loading ? <div className="grid place-items-center py-10"><Spinner /></div> : alts.error ? <ErrorState error={alts.error} onRetry={alts.reload} /> : !alts.data?.length ? (
        <p className="py-8 text-center text-sm text-muted">{cheaper ? 'No cheaper recipes fit your preferences for this meal.' : 'No other recipes fit your preferences for this meal.'}</p>
      ) : (
        <ul className="space-y-2">
          {alts.data.map((a) => (
            <li key={a.recipe._id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
              <SmartImage src={a.recipe.imageUrl} alt="" className="size-16 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <Link to={`/app/recipes/${a.recipe._id}`} className="font-medium text-ink hover:text-brand">{a.recipe.title}</Link>
                <p className="text-xs text-muted">{a.reasons?.[0]}</p>
                <p className="mt-0.5 text-xs text-muted">~{money(a.estimatedCost, currency)}{a.saving > 0 && <span className="ml-1 font-medium text-good">saves {money(a.saving, currency)}</span>}{a.missing?.length ? ` · need ${a.missing.length} item${a.missing.length > 1 ? 's' : ''}` : ' · all in kitchen'}</p>
              </div>
              <Button size="sm" loading={busy === a.recipe._id} onClick={() => replace({ recipeId: a.recipe._id }, a.recipe._id)}>Choose</Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

function MealRow({ meal, currency, onUpdate, onReplace, pending }) {
  const r = meal.recipe
  const cooked = meal.status === 'cooked'
  const skipped = meal.status === 'skipped'
  return (
    <div className={cx('flex gap-3 rounded-2xl border p-3 transition', cooked ? 'border-good/30 bg-good-soft/40' : skipped ? 'border-line opacity-60' : 'border-line bg-surface')}>
      <SmartImage src={r?.imageUrl} alt="" className="size-16 shrink-0 rounded-xl sm:size-20" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{MEAL_LABEL[meal.mealType]}</span>
          {cooked && <Badge tone="good" icon={Check}>Cooked</Badge>}
          {skipped && <Badge tone="neutral" icon={SkipForward}>Skipped</Badge>}
          {meal.locked && <Badge tone="info" icon={Lock}>Locked</Badge>}
        </div>
        {r ? <Link to={`/app/recipes/${r._id}`} className={cx('mt-0.5 block font-medium leading-snug text-ink hover:text-brand', skipped && 'line-through')}>{r.title}</Link> : <p className="text-sm text-muted">Recipe removed</p>}
        <p className="mt-0.5 text-xs text-muted">{meal.servings} serving{meal.servings > 1 ? 's' : ''} · <Flame className="inline size-3" /> {Math.round(meal.calories)} kcal pp · ~{money(meal.estimatedCost, currency)}</p>
        {meal.reason && <p className="mt-0.5 text-xs text-brand">✦ {meal.reason}</p>}
        {meal.missingIngredients?.length > 0 && <p className="mt-0.5 text-xs text-muted">Need: {meal.missingIngredients.slice(0, 4).join(', ')}{meal.missingIngredients.length > 4 ? ` +${meal.missingIngredients.length - 4}` : ''}</p>}
        <div className="mt-2 flex flex-wrap gap-1">
          {!cooked && !skipped && <>
            <Button size="xs" variant="soft" icon={Check} loading={pending === 'cooked'} onClick={() => onUpdate({ status: 'cooked' }, 'cooked')}>Cooked</Button>
            <Button size="xs" variant="ghost" icon={SkipForward} loading={pending === 'skipped'} onClick={() => onUpdate({ status: 'skipped' }, 'skipped')}>Skip</Button>
            <Button size="xs" variant="ghost" icon={Repeat} onClick={onReplace}>Replace</Button>
          </>}
          {skipped && <Button size="xs" variant="ghost" icon={Undo2} loading={pending === 'planned'} onClick={() => onUpdate({ status: 'planned' }, 'planned')}>Restore</Button>}
          {!cooked && <Button size="xs" variant="ghost" icon={meal.locked ? Unlock : Lock} loading={pending === 'lock'} onClick={() => onUpdate({ locked: !meal.locked }, 'lock')}>{meal.locked ? 'Unlock' : 'Lock'}</Button>}
        </div>
      </div>
    </div>
  )
}

export default function Planner() {
  const { id } = useParams()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const { currency } = useAuth()
  const plan = useApi(() => get(id ? `/meal-plans/${id}` : '/meal-plans/current'), [id])
  const history = useApi(() => get('/meal-plans', { limit: 10 }), [])
  const [genType, setGenType] = useState('weekly')
  const [startDate, setStartDate] = useState(toInputDate(new Date()))
  const [busy, setBusy] = useState('')
  const [pendingMeal, setPendingMeal] = useState({})
  const [replacing, setReplacing] = useState(null)
  const p = plan.data

  const generate = async () => {
    setBusy('gen')
    try {
      const { data, message } = await post('/meal-plans/generate', { type: genType, startDate })
      toast.success(message)
      history.refresh()
      if (id) navigate(`/app/planner/${data._id}`); else plan.setData(data)
    } catch (e) { toast.error(apiError(e).message) } finally { setBusy('') }
  }
  const regenerate = async () => {
    setBusy('regen')
    try { const { data, message } = await post(`/meal-plans/${p._id}/regenerate`); plan.setData(data); toast.success(message) } catch (e) { toast.error(apiError(e).message) } finally { setBusy('') }
  }
  const remove = async () => {
    if (!(await confirm({ title: 'Delete this meal plan?', message: 'Logged meals and nutrition records are kept.', danger: true, confirmText: 'Delete' }))) return
    try { await del(`/meal-plans/${p._id}`); toast.success('Meal plan deleted'); history.refresh(); if (id) navigate('/app/planner'); else plan.setData(null) } catch (e) { toast.error(apiError(e).message) }
  }
  const updateMeal = async (meal, body, key) => {
    setPendingMeal({ [meal._id]: key })
    try {
      const { data, message } = await patch(`/meal-plans/${p._id}/meals/${meal._id}`, body)
      plan.setData(data.plan)
      if (data.cook) toast.success(message, { description: data.cook.deducted.length ? `${data.cook.deducted.length} kitchen items updated and nutrition logged.` : 'Nutrition logged.' })
      else toast.success(message)
    } catch (e) { toast.error(apiError(e).message) } finally { setPendingMeal({}) }
  }
  const groceryList = async () => {
    setBusy('grocery')
    try { const { data, message } = await post('/grocery-lists/from-plan', { mealPlanId: p._id }); toast.success(message || 'Grocery list created'); navigate(`/app/grocery/${data._id}`) } catch (e) { toast.error(apiError(e).message) } finally { setBusy('') }
  }

  const today = toInputDate(new Date())
  const generator = (
    <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end">
      <div><p className="mb-1.5 text-sm font-medium text-ink-2">Plan length</p><Segmented value={genType} onChange={setGenType} options={[{ value: 'daily', label: 'One day' }, { value: 'weekly', label: 'Full week' }]} /></div>
      <label className="text-sm font-medium text-ink-2">Start date
        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="mt-1.5 block h-10 rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus:border-brand" />
      </label>
      <Button icon={Plus} loading={busy === 'gen'} onClick={generate} className="sm:ml-auto">Generate plan</Button>
    </Card>
  )

  const over = p && p.budget > 0 && p.totalCost > p.budget
  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Meal planner" title="Your budget-friendly meal plan" description="Plans use your kitchen first, respect your preferences and stay within your budget. Costs are estimates from your price database." />

      {plan.loading ? <div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div> : plan.error ? <ErrorState error={plan.error} onRetry={plan.reload} /> : !p ? (
        <>
          {generator}
          <Card><EmptyState icon={CalendarDays} title="No active plan for today" description="Generate a daily or weekly plan. You can replace, lock or skip any meal afterwards." /></Card>
        </>
      ) : (
        <>
          <Card className="p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2"><h2 className="font-display text-xl text-ink">{p.name}</h2><Badge tone="brand" className="capitalize">{p.type}</Badge>{p.status === 'archived' && <Badge>Archived</Badge>}</div>
                <p className="mt-0.5 text-sm text-muted">{fmtDate(p.startDate)} – {fmtDate(p.endDate)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" icon={RefreshCw} loading={busy === 'regen'} onClick={regenerate}>Regenerate</Button>
                <Button icon={ShoppingCart} loading={busy === 'grocery'} onClick={groceryList}>Create grocery list</Button>
                <Button variant="danger-soft" icon={Trash2} onClick={remove} aria-label="Delete plan" />
              </div>
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <div>
                <ProgressBar value={p.totalCost} max={p.budget || 1} label={<span className="inline-flex items-center gap-1.5"><Wallet className="size-3.5" />Estimated spend vs budget</span>} showValue={`${money(p.totalCost, p.currency || currency)} of ${money(p.budget, p.currency || currency)}`} height="h-2.5" />
                <EstimateNote className="mt-1.5 block">Cost of ingredients you still need to buy · not live prices</EstimateNote>
              </div>
              <p className={cx('text-sm font-medium', over ? 'text-critical' : 'text-good')}>{over ? `${money(p.totalCost - p.budget, currency)} over budget` : `${money(p.budget - p.totalCost, currency)} under budget`}</p>
            </div>
            {p.warnings?.length > 0 && <div className="mt-4 space-y-1">{p.warnings.map((w) => <p key={w} className="flex gap-2 rounded-xl bg-warning-soft/70 px-3 py-2 text-sm text-ink-2"><AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />{w}</p>)}</div>}
            <p className="mt-3 flex gap-1.5 text-xs text-muted"><Info className="mt-0.5 size-3.5 shrink-0" />Regenerate keeps locked and cooked meals. Marking a meal cooked updates your kitchen and nutrition log.</p>
          </Card>

          <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
            {p.days.map((d) => {
              const isToday = toInputDate(d.date) === today
              return (
                <Card key={d._id} className={cx('p-4', isToday && 'ring-2 ring-brand/40')}>
                  <div className="mb-3 flex items-center justify-between">
                    <div><p className="font-semibold text-ink">{fmtDay(d.date)}{isToday && <span className="ml-2 text-xs font-medium text-brand">Today</span>}</p><p className="text-xs text-muted">{fmtDateLong(d.date)}</p></div>
                    <div className="text-right text-xs text-muted"><p className="font-semibold tabular-nums text-ink">~{money(d.totalCost, currency)}</p><p className="tabular-nums">{Math.round(d.totalCalories || 0)} kcal pp</p></div>
                  </div>
                  <div className="space-y-2">
                    {d.meals.map((m) => <MealRow key={m._id} meal={m} currency={currency} pending={pendingMeal[m._id]} onUpdate={(body, key) => updateMeal(m, body, key)} onReplace={() => setReplacing(m)} />)}
                  </div>
                </Card>
              )
            })}
          </div>

          <details className="group">
            <summary className="cursor-pointer list-none text-sm font-medium text-brand">+ Generate a new plan</summary>
            <div className="mt-3">{generator}</div>
          </details>
        </>
      )}

      {history.data?.length > 0 && (
        <Card className="p-5">
          <h3 className="mb-3 inline-flex items-center gap-2 text-[15px] font-semibold text-ink"><History className="size-4" />Plan history</h3>
          <ul className="divide-y divide-line">
            {history.data.map((h) => (
              <li key={h._id}>
                <Link to={`/app/planner/${h._id}`} className={cx('flex items-center justify-between gap-3 py-2.5 text-sm hover:text-brand', p?._id === h._id && 'font-semibold text-brand')}>
                  <span className="truncate">{h.name} <span className="text-xs font-normal capitalize text-muted">· {h.type}</span></span>
                  <span className="shrink-0 tabular-nums text-muted">~{money(h.totalCost, h.currency || currency)} / {money(h.budget, h.currency || currency)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <AlternativesModal open={!!replacing} meal={replacing} planId={p?._id} currency={currency} onClose={() => setReplacing(null)} onReplaced={(data) => plan.setData(data)} />
    </div>
  )
}
