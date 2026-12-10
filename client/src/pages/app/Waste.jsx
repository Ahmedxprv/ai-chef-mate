import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts'
import { Recycle, Clock, AlertTriangle, Leaf, Lightbulb, Utensils, Ban, ChefHat, CheckCircle2, TrendingDown, TrendingUp } from 'lucide-react'
import { get } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Badge, Card, CardHeader, EmptyState, ErrorState, PageHeader, Pagination, Segmented, StatCard, cx } from '../../components/ui'
import { RecipeCard, RecipeCardSkeleton, ExpiryText, EstimateNote } from '../../components/shared'
import { ChartCard, ChartTooltip, axisProps, gridProps, barProps, cursorProps } from '../../components/charts/ChartKit'
import { UseItemModal } from '../../components/kitchen/kitchen'
import { CATEGORY_EMOJI, fmtDate, money, qty } from '../../utils/format'

const TIPS = [
  { title: 'First in, first out', text: 'Move older items to the front of the fridge so they get used first.' },
  { title: 'Freeze before it turns', text: 'Bread, ripe bananas, cooked grains and most meats freeze well - freeze them a day before expiry.' },
  { title: 'Plan around expiry', text: 'Generate a meal plan: it prioritises recipes that use ingredients expiring soonest.' },
  { title: 'Shop with a list', text: 'Lists built from your plan subtract what you already have, so you buy only what you need.' },
  { title: '"Best before" is not "use by"', text: 'Best-before dates are about quality. Use-by dates on meat, fish and dairy are about safety - follow them.' },
]
const monthLabel = (m) => new Date(`${m}-01T00:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })
const ACTION_BADGE = { consumed: { tone: 'good', label: 'Used', icon: CheckCircle2 }, discarded: { tone: 'warning', label: 'Discarded', icon: Ban }, expired: { tone: 'critical', label: 'Expired', icon: AlertTriangle } }

function ItemList({ items, empty, onUse, onDiscard }) {
  if (!items.length) return <EmptyState compact icon={CheckCircle2} title={empty} />
  return (
    <ul className="divide-y divide-line">
      {items.map((it) => (
        <li key={it._id} className="flex items-center gap-3 py-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-lg" aria-hidden>{CATEGORY_EMOJI[it.category] || '🧺'}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium capitalize text-ink">{it.name}</p>
            <p className="text-xs text-muted">{qty(it.quantity, it.unit)} · <ExpiryText daysLeft={it.daysLeft} /></p>
          </div>
          <button onClick={() => onUse(it)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-brand hover:bg-brand-soft"><Utensils className="size-3.5" />Use</button>
          <button onClick={() => onDiscard(it)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-critical hover:bg-critical-soft"><Ban className="size-3.5" />Discard</button>
        </li>
      ))}
    </ul>
  )
}

export default function Waste() {
  const { currency } = useAuth()
  const expiring = useApi(() => get('/inventory', { status: 'expiring_soon', sort: 'expiry', limit: 50 }), [])
  const expired = useApi(() => get('/inventory', { status: 'expired', sort: 'expiry', limit: 50 }), [])
  const rescue = useApi(() => get('/recipes/expiring'), [])
  const waste = useApi(() => get('/analytics/waste'), [])
  const [action, setAction] = useState('')
  const [page, setPage] = useState(1)
  const ledger = useApi(() => get('/analytics/ledger', { page, limit: 10, ...(action && { action }) }), [page, action])
  const [target, setTarget] = useState({ item: null, mode: 'consume' })

  const refreshAll = () => { expiring.refresh(); expired.refresh(); rescue.refresh(); waste.refresh(); ledger.refresh() }
  const w = waste.data
  const cur = w?.currency || currency
  const trend = (w?.trend || []).map((t) => ({ ...t, label: monthLabel(t.month) }))
  const hasTrend = trend.some((t) => t.consumedValue || t.wastedValue)
  const rateChange = w?.wasteRateChange ?? 0

  return (
    <div>
      <PageHeader eyebrow="Kitchen" title="Expiry & food waste" description="Rescue ingredients before they expire and see how much food - and money - you're saving." />

      {/* KPIs */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard loading={waste.loading && !w} label="Wasted this month" value={money(w?.current?.wastedValue || 0, cur)} icon={Recycle} tone="critical" sub={<EstimateNote>Estimated value</EstimateNote>} />
        <StatCard loading={waste.loading && !w} label="Used this month" value={money(w?.current?.consumedValue || 0, cur)} icon={Leaf} tone="good" sub={`${w?.current?.consumedCount || 0} items used`} />
        <StatCard loading={waste.loading && !w} label="Rescued items" value={w?.current?.rescuedCount || 0} icon={CheckCircle2} tone="brand" sub="used close to expiry" />
        <StatCard loading={waste.loading && !w} label="Waste rate" value={`${w?.current?.wasteRate ?? 0}%`} icon={rateChange > 0 ? TrendingUp : TrendingDown} tone={rateChange > 0 ? 'critical' : 'good'}
          trend={w?.previous && rateChange !== 0 ? { direction: rateChange > 0 ? 'up' : 'down', good: rateChange < 0, label: `${Math.abs(rateChange)} pts` } : null} sub="vs last month" />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <CardHeader title="Expiring soon" subtitle="Use these in the next few days" icon={Clock} />
          {expiring.error ? <ErrorState error={expiring.error} onRetry={expiring.reload} /> : expiring.loading && !expiring.data ? <div className="skeleton h-40" />
            : <ItemList items={expiring.data || []} empty="Nothing is expiring soon" onUse={(item) => setTarget({ item, mode: 'consume' })} onDiscard={(item) => setTarget({ item, mode: 'discard' })} />}
        </Card>
        <Card className="p-5">
          <CardHeader title="Expired" subtitle="Check before using - discard if unsafe" icon={AlertTriangle} />
          {expired.error ? <ErrorState error={expired.error} onRetry={expired.reload} /> : expired.loading && !expired.data ? <div className="skeleton h-40" />
            : <ItemList items={expired.data || []} empty="No expired items" onUse={(item) => setTarget({ item, mode: 'consume' })} onDiscard={(item) => setTarget({ item, mode: 'discard' })} />}
        </Card>
      </div>

      {/* rescue recipes */}
      <section id="rescue" className="mb-6 scroll-mt-20">
        <div className="mb-4">
          <h2 className="font-display text-2xl text-ink">Rescue recipes</h2>
          <p className="text-sm text-muted">Recipes that use your soonest-expiring ingredients, filtered by your diet and allergies.</p>
        </div>
        {rescue.error ? <Card><ErrorState error={rescue.error} onRetry={rescue.reload} /></Card>
          : rescue.loading && !rescue.data ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <RecipeCardSkeleton key={i} />)}</div>
          : !rescue.data?.recipes?.length ? (
            <Card><EmptyState compact icon={ChefHat} title={rescue.data?.expiring?.length ? 'No matching recipes' : 'Nothing to rescue right now'}
              description={rescue.data?.expiring?.length ? 'None of the recipes fit both your preferences and your expiring items. Try the AI assistant for ideas.' : "When ingredients are close to expiry, we'll suggest recipes here."}
              action={rescue.data?.expiring?.length ? <Link to="/app/assistant" className="text-sm font-medium text-brand hover:underline">Ask the assistant</Link> : null} /></Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {rescue.data.recipes.slice(0, 8).map((r, i) => (
                <RecipeCard key={r.recipe._id} recipe={r.recipe} analysis={r} currency={cur} index={i}
                  footer={r.usesExpiring?.length ? <p className="mt-2 text-xs text-warning">Uses {r.usesExpiring.map((u) => u.name).join(', ')}</p> : null} />
              ))}
            </div>
          )}
      </section>

      <div className="mb-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <ChartCard title="Used vs wasted" subtitle="Estimated value per month" height={260}
          legend={[{ label: 'Used', color: 'var(--series-2)' }, { label: 'Wasted', color: 'var(--series-3)' }]}
          empty={waste.loading && !w ? 'Loading...' : !hasTrend ? 'Use or discard items to see your monthly trend.' : null}
          table={{ columns: [
            { key: 'label', label: 'Month' },
            { key: 'consumedValue', label: 'Used', format: (v) => money(v, cur) },
            { key: 'wastedValue', label: 'Wasted', format: (v) => money(v, cur) },
            { key: 'wasteRate', label: 'Waste rate', format: (v) => `${v}%` },
          ], rows: trend }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trend} barGap={2} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
              <CartesianGrid {...gridProps} />
              <XAxis dataKey="label" {...axisProps} />
              <YAxis {...axisProps} axisLine={false} width={48} tickFormatter={(v) => money(v, cur, { decimals: 0 })} />
              <Tooltip cursor={cursorProps} content={<ChartTooltip formatter={(v) => money(v, cur)} />} />
              <Bar dataKey="consumedValue" name="Used" fill="var(--series-2)" {...barProps} />
              <Bar dataKey="wastedValue" name="Wasted" fill="var(--series-3)" {...barProps} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <Card className="p-5">
          <CardHeader title="Waste-reduction tips" icon={Lightbulb} />
          <ul className="space-y-3">
            {TIPS.map((t) => (
              <li key={t.title} className="flex gap-3">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden />
                <p className="text-sm text-ink-2"><span className="font-medium text-ink">{t.title}.</span> {t.text}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h3 className="text-[15px] font-semibold text-ink">Usage & waste history</h3><p className="text-sm text-muted">Every use and discard you've recorded.</p></div>
          <Segmented size="sm" value={action} onChange={(v) => { setAction(v); setPage(1) }} options={[{ value: '', label: 'All' }, { value: 'consumed', label: 'Used' }, { value: 'discarded', label: 'Discarded' }, { value: 'expired', label: 'Expired' }]} />
        </div>
        {ledger.error ? <ErrorState error={ledger.error} onRetry={ledger.reload} />
          : ledger.loading && !ledger.data ? <div className="skeleton h-48" />
          : !ledger.data?.length ? <EmptyState compact icon={Recycle} title="No history yet" description="When you use or discard ingredients, they'll appear here." />
          : (
            <div className={cx('overflow-x-auto transition-opacity', ledger.loading && 'opacity-60')}>
              <table className="w-full min-w-[560px] text-sm">
                <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="py-2 pr-3 font-medium">Date</th><th className="py-2 pr-3 font-medium">Ingredient</th><th className="py-2 pr-3 font-medium">Amount</th><th className="py-2 pr-3 font-medium">Action</th><th className="py-2 pr-3 text-right font-medium">Est. value</th></tr></thead>
                <tbody>
                  {ledger.data.map((e) => {
                    const b = ACTION_BADGE[e.action] || ACTION_BADGE.consumed
                    return (
                      <tr key={e._id} className="border-b border-line/60 last:border-0">
                        <td className="py-2.5 pr-3 text-muted">{fmtDate(e.date)}</td>
                        <td className="py-2.5 pr-3"><span className="capitalize text-ink">{e.name}</span>{e.recipe?.title && <span className="block text-xs text-muted">in {e.recipe.title}</span>}{e.reason && <span className="block text-xs text-muted">{e.reason}</span>}</td>
                        <td className="py-2.5 pr-3 tabular-nums text-ink-2">{qty(e.quantity, e.unit)}</td>
                        <td className="py-2.5 pr-3"><div className="flex flex-wrap gap-1"><Badge tone={b.tone} icon={b.icon}>{b.label}</Badge>{e.rescued && <Badge tone="brand" icon={Leaf}>Rescued</Badge>}</div></td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-ink">{money(e.estimatedValue || 0, cur)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-[11px] text-muted">Values are estimated from your price database ({cur}).</p>
            </div>
          )}
        <Pagination className="mt-4" page={page} pages={ledger.meta?.pages} onChange={setPage} />
      </Card>

      <UseItemModal open={!!target.item} item={target.item} mode={target.mode} onClose={() => setTarget({ item: null, mode: 'consume' })} onDone={refreshAll} />
    </div>
  )
}
