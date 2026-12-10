import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Search, Info, RotateCcw, Check, ArrowLeft, Tag } from 'lucide-react'
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Select, Skeleton, cx } from '../../components/ui'
import { useApi, useDebounce } from '../../hooks/useApi'
import { apiError, get, put } from '../../services/api'
import { money, titleCase } from '../../utils/format'

function PriceRow({ item, currency, onSaved }) {
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)

  const start = () => { setDraft(String(item.effectivePrice)); setEditing(true) }
  const submit = async (price) => {
    if (price !== null) {
      const n = Number(draft)
      if (draft === '' || !Number.isFinite(n) || n < 0 || n > 100000) { toast.error('Enter a price between 0 and 100000'); return }
      price = n
    }
    setBusy(true)
    try {
      const { message } = await put(`/prices/${item._id}`, { price })
      toast.success(message || 'Price updated')
      setEditing(false)
      onSaved()
    } catch (err) { toast.error(apiError(err).message) } finally { setBusy(false) }
  }

  return (
    <tr className="border-b border-line/60 last:border-0">
      <td className="py-3 pl-5 pr-3">
        <p className="font-medium text-ink">{titleCase(item.name)}</p>
        <p className="text-xs text-muted sm:hidden">{titleCase(item.category)}</p>
      </td>
      <td className="hidden py-3 pr-3 text-sm text-muted sm:table-cell">{titleCase(item.category)}</td>
      <td className="py-3 pr-3 text-right">
        {editing ? (
          <form onSubmit={(e) => { e.preventDefault(); submit(undefined) }} className="ml-auto flex max-w-[180px] items-center justify-end gap-1.5">
            <Input type="number" step="0.01" min={0} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} className="h-9 text-right" aria-label={`Price for ${item.name} per ${item.priceUnit}`} />
            <Button type="submit" size="sm" loading={busy} aria-label="Save price"><Check className="size-4" /></Button>
          </form>
        ) : (
          <button onClick={start} className="group inline-flex flex-col items-end rounded-lg px-2 py-1 hover:bg-surface-2" aria-label={`Edit price for ${item.name}`}>
            <span className="font-semibold tabular-nums text-ink group-hover:text-brand">{money(item.effectivePrice, currency)}</span>
            <span className="text-[11px] text-muted">per {item.priceUnit}</span>
          </button>
        )}
      </td>
      <td className="py-3 pr-5 text-right">
        {item.override != null ? (
          <div className="flex items-center justify-end gap-2">
            <Badge tone="brand">Custom</Badge>
            <Button size="xs" variant="ghost" icon={RotateCcw} onClick={() => submit(null)} disabled={busy} title="Reset to default">Reset</Button>
          </div>
        ) : editing ? (
          <Button size="xs" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        ) : <span className="text-xs text-muted">Default</span>}
      </td>
    </tr>
  )
}

export default function Prices() {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [onlyCustom, setOnlyCustom] = useState(false)
  const q = useDebounce(search, 300)
  const { data, loading, error, reload, refresh } = useApi(() => get('/prices', { search: q || undefined, category: category || undefined }), [q, category])

  const items = useMemo(() => (data?.items || []).filter((i) => !onlyCustom || i.override != null), [data, onlyCustom])
  const meta = useApi(() => get('/ingredients/meta'), [])
  const allCategories = meta.data?.categories || []
  const currency = data?.currency || 'USD'
  const customCount = (data?.items || []).filter((i) => i.override != null).length

  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/app/settings" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="size-4" />Settings</Link>
      <PageHeader title="Ingredient prices" description="The reference prices used to estimate recipe, meal plan and grocery costs. Set your own prices to match where you shop." />

      <div className="mb-5 flex items-start gap-3 rounded-2xl border border-info/25 bg-info-soft/60 p-4 text-sm">
        <Info className="mt-0.5 size-5 shrink-0 text-info" />
        <div className="text-ink-2">
          <p><span className="font-semibold text-ink">These are estimated reference prices, not live grocery prices.</span> They are approximate and will differ from your local shop.</p>
          {data && (
            <p className="mt-1 text-xs text-muted">
              Defaults are stored in {data.baseCurrency} and shown in {currency} using your exchange rate of 1 {data.baseCurrency} = {data.currencyRate} {currency}. Prices you enter are in {currency}.{' '}
              <Link to="/app/settings" className="font-medium text-brand hover:underline">Change currency or rate</Link>
            </p>
          )}
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center">
          <Input icon={Search} placeholder="Search ingredients" value={search} onChange={(e) => setSearch(e.target.value)} containerClass="flex-1" className="sm:max-w-sm" aria-label="Search ingredients" />
          <Select value={category} onChange={(e) => setCategory(e.target.value)} placeholder="All categories" options={allCategories.map((c) => ({ value: c, label: titleCase(c) }))} className="sm:w-48" aria-label="Category" />
          <button onClick={() => setOnlyCustom(!onlyCustom)} aria-pressed={onlyCustom}
            className={cx('inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-sm font-medium transition', onlyCustom ? 'border-brand bg-brand-soft text-brand' : 'border-line-strong text-ink-2 hover:bg-surface-2')}>
            <Tag className="size-4" />Custom only{customCount > 0 && <span className="rounded-full bg-surface px-1.5 text-[11px]">{customCount}</span>}
          </button>
        </div>
        {loading ? (
          <div className="space-y-3 p-5">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : items.length === 0 ? (
          <EmptyState compact icon={Search} title={onlyCustom ? 'No custom prices yet' : 'No ingredients found'} description={onlyCustom ? 'Click any price to set your own.' : 'Try a different search or category.'} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="py-2.5 pl-5 pr-3 font-medium">Ingredient</th>
                  <th className="hidden py-2.5 pr-3 font-medium sm:table-cell">Category</th>
                  <th className="py-2.5 pr-3 text-right font-medium">Estimated price</th>
                  <th className="py-2.5 pr-5 text-right font-medium">Source</th>
                </tr>
              </thead>
              <tbody>{items.map((i) => <PriceRow key={i._id} item={i} currency={currency} onSaved={refresh} />)}</tbody>
            </table>
          </div>
        )}
      </Card>
      {!loading && !error && <p className="mt-3 text-xs text-muted">{items.length} ingredient{items.length === 1 ? '' : 's'} · click a price to edit it.</p>}
    </div>
  )
}
