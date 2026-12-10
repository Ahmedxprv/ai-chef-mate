import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts'
import { Apple, Plus, Trash2, ChevronLeft, ChevronRight, Info, Flame, AlertTriangle } from 'lucide-react'
import { get, post, del, apiError } from '../../services/api'
import { useApi, useDebounce } from '../../hooks/useApi'
import { Button, Card, Input, Select, Modal, Segmented, PageHeader, EmptyState, ErrorState, Skeleton, ProgressRing, ProgressBar, useConfirm, cx } from '../../components/ui'
import { ChartCard, ChartTooltip, axisProps, gridProps, barProps, cursorProps } from '../../components/charts/ChartKit'
import { MEAL_OPTIONS } from '../../components/recipes/helpers'
import { fmtDateLong, fmtDay, fmtDate, toInputDate, MEAL_LABEL, num } from '../../utils/format'

const MACROS = [{ key: 'protein', label: 'Protein' }, { key: 'carbs', label: 'Carbs' }, { key: 'fat', label: 'Fat' }, { key: 'fiber', label: 'Fiber' }]

function AddEntryModal({ open, onClose, date, onAdded }) {
  const [mode, setMode] = useState('recipe')
  const [f, setF] = useState({ mealType: 'lunch', servings: 1, name: '', calories: '', protein: '', carbs: '', fat: '', fiber: '', recipeId: '' })
  const [search, setSearch] = useState('')
  const q = useDebounce(search, 300)
  const recipes = useApi(() => (open && mode === 'recipe' ? get('/recipes', { search: q || undefined, limit: 8, respectPreferences: 'false' }) : Promise.resolve({ data: [] })), [open, mode, q])
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    const body = { mealType: f.mealType, servings: Number(f.servings) || 1, date: new Date(`${date}T12:00:00`).toISOString() }
    if (mode === 'recipe') { if (!f.recipeId) return toast.error('Choose a recipe'); body.recipeId = f.recipeId }
    else {
      if (!f.name.trim()) return toast.error('Enter a food name')
      body.name = f.name.trim()
      for (const k of ['calories', 'protein', 'carbs', 'fat', 'fiber']) if (f[k] !== '') body[k] = Number(f[k])
    }
    setBusy(true)
    try { await post('/nutrition', body); toast.success('Meal logged'); onAdded(); onClose() } catch (e) { toast.error(apiError(e).message) } finally { setBusy(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title="Log a meal" description={fmtDateLong(date)}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} onClick={submit}>Log meal</Button></>}>
      <div className="space-y-4">
        <Segmented value={mode} onChange={setMode} options={[{ value: 'recipe', label: 'From a recipe' }, { value: 'manual', label: 'Enter manually' }]} />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Meal" value={f.mealType} onChange={(e) => setF({ ...f, mealType: e.target.value })} options={MEAL_OPTIONS} />
          <Input label="Servings" type="number" min={0.25} max={20} step={0.25} value={f.servings} onChange={(e) => setF({ ...f, servings: e.target.value })} />
        </div>
        {mode === 'recipe' ? (
          <div>
            <Input placeholder="Search recipes" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search recipes" />
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto scrollbar-thin">
              {(recipes.data || []).map((r) => (
                <li key={r._id}><button type="button" onClick={() => setF({ ...f, recipeId: r._id })} className={cx('flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm', f.recipeId === r._id ? 'bg-brand-soft text-brand' : 'hover:bg-surface-2')}>
                  <span className="truncate">{r.title}</span><span className="shrink-0 text-xs text-muted">{Math.round(r.nutrition?.calories || 0)} kcal</span></button></li>
              ))}
              {!recipes.loading && !recipes.data?.length && <li className="px-3 py-4 text-center text-sm text-muted">No recipes found</li>}
            </ul>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Input label="Food name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} containerClass="col-span-2" maxLength={120} />
            {['calories', 'protein', 'carbs', 'fat', 'fiber'].map((k) => <Input key={k} label={`${k[0].toUpperCase() + k.slice(1)}${k === 'calories' ? ' (kcal)' : ' (g)'}`} type="number" min={0} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />)}
            <p className="col-span-2 text-xs text-muted">Values are per serving as you enter them. Leave unknown values blank.</p>
          </div>
        )}
      </div>
    </Modal>
  )
}

export default function Nutrition() {
  const confirm = useConfirm()
  const [date, setDate] = useState(toInputDate(new Date()))
  const [range, setRange] = useState(7)
  const [adding, setAdding] = useState(false)
  const daily = useApi(() => get('/nutrition/daily', { date }), [date])
  const weekly = useApi(() => get('/nutrition/weekly', { days: range }), [range])
  const shift = (n) => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() + n); setDate(toInputDate(d)) }
  const isToday = date === toInputDate(new Date())

  const remove = async (r) => {
    if (!(await confirm({ title: 'Remove entry?', message: `Remove "${r.name}" from your log?`, danger: true, confirmText: 'Remove' }))) return
    try { await del(`/nutrition/${r._id}`); toast.success('Entry removed'); daily.refresh(); weekly.refresh() } catch (e) { toast.error(apiError(e).message) }
  }

  const d = daily.data
  const records = d ? d.byMeal.flatMap((m) => m.records) : []
  const w = weekly.data
  const chartData = (w?.days || []).map((x) => ({ ...x, label: range > 7 ? fmtDate(x.date) : fmtDay(x.date) }))
  const target = w?.targets?.calories

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Nutrition" title="Nutrition tracker" description="Follow your intake against the targets you set in Settings." actions={<Button icon={Plus} onClick={() => setAdding(true)}>Log a meal</Button>} />

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" icon={ChevronLeft} onClick={() => shift(-1)} aria-label="Previous day" />
        <input type="date" value={date} max={toInputDate(new Date())} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" className="h-9 rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink outline-none focus:border-brand" />
        <Button variant="secondary" size="sm" icon={ChevronRight} onClick={() => shift(1)} disabled={isToday} aria-label="Next day" />
        {!isToday && <Button variant="ghost" size="sm" onClick={() => setDate(toInputDate(new Date()))}>Today</Button>}
        <span className="ml-1 text-sm font-medium text-ink">{fmtDateLong(date)}</span>
      </div>

      {daily.loading ? <div className="grid gap-5 lg:grid-cols-3"><Skeleton className="h-64" /><Skeleton className="h-64 lg:col-span-2" /></div> : daily.error ? <ErrorState error={daily.error} onRetry={daily.reload} /> : (
        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          <Card className="flex flex-col items-center p-5">
            <ProgressRing value={d.totals.calories} max={d.targets.calories || 1} size={170} stroke={12}>
              <div><p className="font-display text-3xl tabular-nums text-ink">{num(d.totals.calories)}</p><p className="text-xs text-muted">of {num(d.targets.calories)} kcal</p></div>
            </ProgressRing>
            <div className="mt-6 w-full space-y-3">
              {MACROS.map((m) => <ProgressBar key={m.key} value={d.totals[m.key] || 0} max={d.targets[m.key] || 1} label={m.label} showValue={`${num(d.totals[m.key], 1)} / ${num(d.targets[m.key])} g`} />)}
            </div>
            {d.incomplete && <p className="mt-4 flex gap-1.5 text-xs text-warning"><AlertTriangle className="mt-px size-3.5 shrink-0" />Some entries have incomplete nutrition data.</p>}
          </Card>
          <Card className="p-5">
            <h2 className="mb-3 text-[15px] font-semibold text-ink">Meal log</h2>
            {!records.length ? (
              <EmptyState compact icon={Apple} title="Nothing logged for this day" description="Log meals manually, from a recipe, or mark planned meals as cooked."
                action={<><Button size="sm" icon={Plus} onClick={() => setAdding(true)}>Log a meal</Button><Link to="/app/planner"><Button size="sm" variant="secondary">Open planner</Button></Link></>} />
            ) : (
              <div className="space-y-4">
                {d.byMeal.filter((m) => m.records.length).map((m) => (
                  <div key={m.mealType}>
                    <div className="mb-1.5 flex items-center justify-between text-xs"><span className="font-semibold uppercase tracking-wider text-muted">{MEAL_LABEL[m.mealType]}</span><span className="tabular-nums text-muted">{num(m.calories)} kcal</span></div>
                    <ul className="space-y-1.5">
                      {m.records.map((r) => (
                        <li key={r._id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2 text-sm">
                          <Flame className="size-4 shrink-0 text-warm" />
                          <div className="min-w-0 flex-1">
                            {r.recipe?._id ? <Link to={`/app/recipes/${r.recipe._id}`} className="font-medium text-ink hover:text-brand">{r.name}</Link> : <span className="font-medium text-ink">{r.name}</span>}
                            <p className="text-xs text-muted tabular-nums">{r.servings} serving{r.servings !== 1 ? 's' : ''} · P {num(r.protein, 1)}g · C {num(r.carbs, 1)}g · F {num(r.fat, 1)}g{r.isEstimated ? ' · estimated' : ''}{(r.dataCompleteness ?? 1) < 1 ? ` · ${Math.round(r.dataCompleteness * 100)}% complete` : ''}</p>
                          </div>
                          <span className="shrink-0 font-semibold tabular-nums text-ink">{num(r.calories)}</span>
                          <button onClick={() => remove(r)} aria-label={`Remove ${r.name}`} className="rounded-lg p-1.5 text-muted hover:bg-critical-soft hover:text-critical"><Trash2 className="size-4" /></button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {weekly.error ? <ErrorState error={weekly.error} onRetry={weekly.reload} /> : (
        <ChartCard title="Calories per day" subtitle={w ? (w.averages ? `Average ${num(w.averages.calories)} kcal over ${w.daysLogged} logged day${w.daysLogged !== 1 ? 's' : ''} · dashed line = your target` : 'No days logged in this period') : 'Loading…'}
          action={<Segmented size="sm" value={range} onChange={setRange} options={[{ value: 7, label: '7d' }, { value: 30, label: '30d' }]} />}
          empty={weekly.loading ? 'Loading…' : !w?.daysLogged ? 'Log meals to see your daily calorie trend.' : null}
          table={{ columns: [{ key: 'label', label: 'Day' }, { key: 'calories', label: 'kcal', format: (v) => num(v) }, { key: 'protein', label: 'Protein g' }, { key: 'carbs', label: 'Carbs g' }, { key: 'fat', label: 'Fat g' }, { key: 'meals', label: 'Meals' }], rows: chartData }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={12} />
              <YAxis {...axisProps} axisLine={false} width={48} />
              <Tooltip cursor={cursorProps} content={<ChartTooltip formatter={(v) => `${num(v)} kcal`} />} />
              {target ? <ReferenceLine y={target} stroke="var(--muted)" strokeDasharray="4 4" /> : null}
              <Bar dataKey="calories" name="Calories" fill="var(--series-1)" {...barProps} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      )}

      <p className="flex gap-2 rounded-2xl bg-surface-2 p-4 text-xs text-muted"><Info className="mt-px size-4 shrink-0" />{d?.disclaimer || 'Nutrition values are estimates and may be incomplete.'} Talk to a qualified professional for personal dietary advice.</p>

      <AddEntryModal key={adding ? 'open' : 'closed'} open={adding} onClose={() => setAdding(false)} date={date} onAdded={() => { daily.refresh(); weekly.refresh() }} />
    </div>
  )
}
