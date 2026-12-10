/**
 * Chart kit - shared Recharts styling following the data-viz rules:
 *  - validated categorical palette (CSS vars --series-1..6, light & dark selected separately)
 *  - thin marks: bars <= 24px with 4px rounded data-end, 2px lines, >= 8px dots with surface ring
 *  - hairline solid recessive grid, one y-axis only
 *  - tooltip on every chart; legend for >= 2 series; text in text tokens, never series colour
 * Palette order is fixed: assign series by entity, never by rank.
 */
import { Table2, BarChart3 } from 'lucide-react'
import { useState } from 'react'
import { Card, cx } from '../ui'

export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-6)']

export const axisProps = {
  tick: { fill: 'var(--muted)', fontSize: 12 },
  tickLine: false,
  axisLine: { stroke: 'var(--chart-grid)' },
}
export const gridProps = { stroke: 'var(--chart-grid)', strokeDasharray: '0', vertical: false }
export const barProps = { maxBarSize: 24, radius: [4, 4, 0, 0] }
export const lineProps = { strokeWidth: 2, dot: false, activeDot: { r: 5, stroke: 'var(--chart-surface)', strokeWidth: 2 }, strokeLinecap: 'round', strokeLinejoin: 'round' }
export const cursorProps = { fill: 'var(--surface-2)', opacity: 0.6 }

export function ChartTooltip({ active, payload, label, formatter, labelFormatter }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 shadow-[var(--shadow-lift)] text-xs">
      <p className="mb-1 font-semibold text-ink">{labelFormatter ? labelFormatter(label) : label}</p>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2 py-0.5">
          <span className="size-2.5 rounded-full" style={{ background: p.color || p.fill }} />
          <span className="text-muted">{p.name}</span>
          <span className="ml-auto pl-4 font-semibold tabular-nums text-ink">{formatter ? formatter(p.value, p.dataKey) : p.value}</span>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items, className }) {
  return (
    <div className={cx('flex flex-wrap gap-x-4 gap-y-1', className)}>
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5 text-xs text-ink-2">
          <span className="size-2.5 rounded-sm" style={{ background: i.color }} />{i.label}
        </span>
      ))}
    </div>
  )
}

/**
 * Card wrapper with title, optional legend, and a chart/table toggle (accessible table view).
 * `table` = { columns: [{key,label,format?}], rows: [] }
 */
export function ChartCard({ title, subtitle, legend, action, children, table, height = 260, className, empty }) {
  const [view, setView] = useState('chart')
  return (
    <Card className={cx('p-5', className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1">
          {action}
          {table && !empty && (
            <button onClick={() => setView(view === 'chart' ? 'table' : 'chart')} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink" aria-label={view === 'chart' ? 'Show as table' : 'Show as chart'} title={view === 'chart' ? 'Table view' : 'Chart view'}>
              {view === 'chart' ? <Table2 className="size-4" /> : <BarChart3 className="size-4" />}
            </button>
          )}
        </div>
      </div>
      {legend && !empty && view === 'chart' && <Legend items={legend} className="mb-3" />}
      {empty ? (
        <div className="grid place-items-center rounded-xl border border-dashed border-line text-center text-sm text-muted" style={{ height }}>
          <div className="px-6">{empty}</div>
        </div>
      ) : view === 'chart' ? (
        <div style={{ height }}>{children}</div>
      ) : (
        <div className="overflow-auto scrollbar-thin" style={{ maxHeight: height }}>
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-xs text-muted">{table.columns.map((c) => <th key={c.key} className="py-2 pr-3 font-medium">{c.label}</th>)}</tr></thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} className="border-b border-line/60 last:border-0">
                  {table.columns.map((c) => <td key={c.key} className="py-2 pr-3 tabular-nums text-ink-2">{c.format ? c.format(r[c.key], r) : r[c.key]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
