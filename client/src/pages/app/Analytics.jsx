import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from 'recharts'
import { Wallet, Recycle, Leaf, BarChart3, Info } from 'lucide-react'
import { get } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Card, PageHeader, Segmented, StatCard, ErrorState, Skeleton, EmptyState, Button, SmartImage } from '../../components/ui'
import WeeklyReport from '../../components/insights/WeeklyReport'
import { ChartCard, ChartTooltip, axisProps, gridProps, barProps, lineProps, cursorProps } from '../../components/charts/ChartKit'
import { money, num, fmtDate, titleCase, CATEGORY_EMOJI } from '../../utils/format'

const monthLabel = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' })

/** Horizontal ranked list with inline bars (simpler and more legible than a chart for top-N). */
function RankList({ title, subtitle, rows, value, label, format, color = 'var(--series-1)', empty }) {
  const max = Math.max(1, ...rows.map(value))
  return (
    <Card className="p-5">
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
      {!rows.length ? <p className="mt-6 rounded-xl border border-dashed border-line py-10 text-center text-sm text-muted">{empty}</p> : (
        <ul className="mt-4 space-y-2.5">
          {rows.map((r, i) => (
            <li key={i} className="text-sm">
              <div className="mb-1 flex justify-between gap-2"><span className="truncate capitalize text-ink-2">{label(r)}</span><span className="shrink-0 tabular-nums font-medium text-ink">{format(r)}</span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full" style={{ width: `${(value(r) / max) * 100}%`, background: color }} /></div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

export default function Analytics() {
  const { currency } = useAuth()
  const [months, setMonths] = useState(6)
  const { data, loading, error, reload } = useApi(() => get('/analytics/overview', { months }), [months])
  const cur = data?.currency || currency
  const m = (v) => money(v, cur)

  const header = (
    <PageHeader eyebrow="Insights" title="Kitchen analytics" description="Spending, waste and cooking habits calculated from your own activity. Amounts are estimates from your price database."
      actions={<Segmented value={months} onChange={setMonths} options={[{ value: 3, label: '3 months' }, { value: 6, label: '6 months' }, { value: 12, label: '12 months' }]} />} />
  )
  if (loading) return <div>{header}<div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div><div className="mt-5 grid gap-5 lg:grid-cols-2"><Skeleton className="h-80" /><Skeleton className="h-80" /></div></div>
  if (error) return <div>{header}<ErrorState error={error} onRetry={reload} /></div>

  const s = data.summary
  const expenses = data.monthlyExpenses.map((x) => ({ ...x, label: monthLabel(x.month) }))
  const weeks = data.weeklyBudget.map((x) => ({ ...x, label: fmtDate(x.week) }))
  const waste = data.wasteTrend.map((x) => ({ ...x, label: monthLabel(x.month) }))
  const nutrition = data.nutritionHistory.map((x) => ({ ...x, label: fmtDate(x.date) }))
  const hasSpend = expenses.some((x) => x.total > 0)
  const hasWaste = waste.some((x) => x.consumedCount + x.wastedCount > 0)
  const hasNutrition = nutrition.some((x) => x.meals > 0)
  const isEmpty = !hasSpend && !hasWaste && !hasNutrition && !data.topRecipes.length
  const weeklyBudget = s.weeklyBudget || weeks[0]?.budget

  return (
    <div className="space-y-5">
      {header}
      <div id="weekly"><WeeklyReport /></div>
      {isEmpty ? (
        <Card><EmptyState icon={BarChart3} title="No activity yet" description="Analytics fill in as you add groceries, cook recipes, log meals and use up ingredients."
          action={<><Link to="/app/inventory"><Button>Add ingredients</Button></Link><Link to="/app/planner"><Button variant="secondary">Plan meals</Button></Link></>} /></Card>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Spent this month" value={m(s.spentThisMonth)} icon={Wallet} sub={`Last month ${m(s.spentLastMonth)}`} />
            <StatCard label="Spent this week" value={m(s.spentThisWeek)} icon={Wallet} tone="info" sub={s.weeklyBudget ? `Budget ${m(s.weeklyBudget)}` : 'No weekly budget set'} />
            <StatCard label="Waste rate (this month)" value={s.wasteRate == null ? "-" : `${num(s.wasteRate, 1)}%`} icon={Recycle} tone="warm" sub={`${m(s.wastedValue)} wasted in ${months} months`}
              trend={s.wasteRateChange ? { direction: s.wasteRateChange < 0 ? 'down' : 'up', good: s.wasteRateChange < 0, label: `${Math.abs(s.wasteRateChange)} pts` } : undefined} />
            <StatCard label="Items rescued" value={num(s.itemsRescued)} icon={Leaf} tone="good" sub="Used before expiring" />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard title="Monthly grocery spend" subtitle="Purchases logged from inventory and grocery lists" empty={!hasSpend && 'No purchases recorded yet.'}
              table={{ columns: [{ key: 'label', label: 'Month' }, { key: 'total', label: 'Spent', format: m }], rows: expenses }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={expenses} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis {...axisProps} axisLine={false} width={56} tickFormatter={(v) => money(v, cur, { decimals: 0 })} />
                  <Tooltip cursor={cursorProps} content={<ChartTooltip formatter={m} />} />
                  <Bar dataKey="total" name="Spent" fill="var(--series-1)" {...barProps} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard title="Weekly spend vs budget" subtitle={weeklyBudget ? `Dashed line = weekly budget (${m(weeklyBudget)})` : 'Set a weekly budget in Settings to compare'} empty={!weeks.some((w) => w.spent > 0) && 'No weekly spending recorded yet.'}
              table={{ columns: [{ key: 'label', label: 'Week of' }, { key: 'spent', label: 'Spent', format: m }, { key: 'budget', label: 'Budget', format: m }, { key: 'usage', label: 'Used', format: (v) => `${v}%` }], rows: weeks }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeks} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={10} />
                  <YAxis {...axisProps} axisLine={false} width={56} domain={[0, (max) => Math.ceil(Math.max(max, weeklyBudget || 0) * 1.1)]} tickFormatter={(v) => money(v, cur, { decimals: 0 })} />
                  <Tooltip cursor={cursorProps} content={<ChartTooltip formatter={m} />} />
                  {weeklyBudget ? <ReferenceLine y={weeklyBudget} stroke="var(--muted)" strokeDasharray="4 4" /> : null}
                  <Bar dataKey="spent" name="Spent" fill="var(--series-2)" {...barProps} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <ChartCard title="Used vs wasted" subtitle="Estimated value of ingredients consumed and wasted each month"
            legend={[{ label: 'Consumed', color: 'var(--series-2)' }, { label: 'Wasted', color: 'var(--series-3)' }]} empty={!hasWaste && 'Use or discard inventory items to track food waste.'}
            table={{ columns: [{ key: 'label', label: 'Month' }, { key: 'consumedValue', label: 'Consumed', format: m }, { key: 'wastedValue', label: 'Wasted', format: m }, { key: 'wasteRate', label: 'Waste rate', format: (v) => `${v}%` }, { key: 'rescuedCount', label: 'Rescued' }], rows: waste }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={waste} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey="label" {...axisProps} />
                <YAxis {...axisProps} axisLine={false} width={56} tickFormatter={(v) => money(v, cur, { decimals: 0 })} />
                <Tooltip cursor={cursorProps} content={<ChartTooltip formatter={m} />} />
                <Bar dataKey="consumedValue" name="Consumed" fill="var(--series-2)" {...barProps} />
                <Bar dataKey="wastedValue" name="Wasted" fill="var(--series-3)" {...barProps} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <div className="grid gap-5 lg:grid-cols-3">
            <RankList title="Most used ingredients" subtitle="By number of times used" rows={data.topIngredients} value={(r) => r.times} label={(r) => r.name} format={(r) => `${r.times}×`} empty="Nothing used yet." />
            <RankList title="Most wasted" subtitle="By estimated value lost" rows={data.wastedIngredients} value={(r) => r.value} label={(r) => r.name} format={(r) => m(r.value)} color="var(--series-3)" empty="No waste recorded - great job!" />
            <RankList title="Consumption by category" subtitle="Estimated value used" rows={data.consumptionByCategory} value={(r) => r.value} label={(r) => `${CATEGORY_EMOJI[r.category] || ''} ${titleCase(r.category)}`} format={(r) => m(r.value)} color="var(--series-2)" empty="Nothing used yet." />
          </div>

          <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
            <ChartCard title="Daily calories" subtitle="Last 30 days, from your nutrition log (estimates)" empty={!hasNutrition && 'Log meals to see your nutrition history.'}
              table={{ columns: [{ key: 'label', label: 'Day' }, { key: 'calories', label: 'kcal', format: (v) => num(v) }, { key: 'protein', label: 'Protein g' }, { key: 'meals', label: 'Meals' }], rows: nutrition }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={nutrition} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" minTickGap={24} />
                  <YAxis {...axisProps} axisLine={false} width={48} />
                  <Tooltip content={<ChartTooltip formatter={(v) => `${num(v)} kcal`} />} />
                  <Line type="monotone" dataKey="calories" name="Calories" stroke="var(--series-1)" {...lineProps} />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>
            <Card className="p-5">
              <h3 className="text-[15px] font-semibold text-ink">Most cooked recipes</h3>
              {!data.topRecipes.length ? <p className="mt-6 rounded-xl border border-dashed border-line py-10 text-center text-sm text-muted">Cook or plan recipes to see favourites here.</p> : (
                <ul className="mt-3 space-y-2">
                  {data.topRecipes.slice(0, 6).map((r) => (
                    <li key={r.recipeId}><Link to={`/app/recipes/${r.recipeId}`} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-surface-2">
                      <SmartImage src={r.imageUrl} alt="" className="size-11 shrink-0 rounded-lg" />
                      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink">{r.title}</span><span className="text-xs text-muted">Cooked {r.cooked}× · planned {r.planned}×</span></span>
                    </Link></li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <p className="flex gap-2 text-xs text-muted"><Info className="mt-px size-3.5 shrink-0" />Values come from your recorded purchases, consumption and logs. Money amounts use your editable price database, not live prices.</p>
        </>
      )}
    </div>
  )
}
