import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Plus, ScanLine, Search, LayoutGrid, List, Pencil, Trash2, Utensils, Ban, Refrigerator, X, SlidersHorizontal, FilterX } from 'lucide-react'
import { get, del, apiError } from '../../services/api'
import { useApi, useDebounce } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Button, Card, EmptyState, ErrorState, Input, PageHeader, Pagination, Select, SmartImage, Segmented, useConfirm, cx } from '../../components/ui'
import { StatusBadge, ExpiryText } from '../../components/shared'
import { ItemFormModal, UseItemModal, useIngredientMeta, STORAGE_LABEL, notifyChanged } from '../../components/kitchen/kitchen'
import { CATEGORY_EMOJI, fmtDate, money, qty, titleCase } from '../../utils/format'

const STATUSES = [
  { value: '', label: 'All' },
  { value: 'fresh', label: 'Fresh', key: 'fresh' },
  { value: 'expiring_soon', label: 'Expiring soon', key: 'expiringSoon' },
  { value: 'expired', label: 'Expired', key: 'expired' },
  { value: 'low_stock', label: 'Low stock', key: 'lowStock' },
]
const SORTS = [
  { value: 'expiry', label: 'Expiry date' },
  { value: 'name', label: 'Name (A-Z)' },
  { value: 'recent', label: 'Recently added' },
  { value: 'quantity', label: 'Quantity' },
]
const LIMIT = 24
const STATUS_ACCENT = { fresh: 'border-l-good', expiring_soon: 'border-l-warning', expired: 'border-l-critical', low_stock: 'border-l-info' }

function ItemActions({ item, onUse, onDiscard, onEdit, onDelete, compact }) {
  const btn = 'grid size-8 place-items-center rounded-lg transition-colors'
  return (
    <div className={cx('flex items-center gap-0.5', compact && 'justify-end')}>
      <button className={cx(btn, 'text-brand hover:bg-brand-soft')} onClick={() => onUse(item)} title="Use" aria-label={`Use ${item.name}`} disabled={item.quantity <= 0}><Utensils className="size-4" /></button>
      <button className={cx(btn, 'text-warning hover:bg-warning-soft')} onClick={() => onDiscard(item)} title="Discard (log waste)" aria-label={`Discard ${item.name}`} disabled={item.quantity <= 0}><Ban className="size-4" /></button>
      <button className={cx(btn, 'text-ink-2 hover:bg-surface-2')} onClick={() => onEdit(item)} title="Edit" aria-label={`Edit ${item.name}`}><Pencil className="size-4" /></button>
      <button className={cx(btn, 'text-critical hover:bg-critical-soft')} onClick={() => onDelete(item)} title="Delete" aria-label={`Delete ${item.name}`}><Trash2 className="size-4" /></button>
    </div>
  )
}

function ItemCard({ item, currency, ...actions }) {
  return (
    <Card className={cx('flex flex-col border-l-4 p-4', STATUS_ACCENT[item.status])}>
      <div className="flex items-start gap-3">
        {item.imageUrl ? <SmartImage src={item.imageUrl} alt="" className="size-12 shrink-0 rounded-xl" />
          : <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-surface-2 text-2xl" aria-hidden>{CATEGORY_EMOJI[item.category] || '🧺'}</span>}
        <div className="min-w-0 flex-1">
          <p className="font-medium capitalize leading-snug text-ink line-clamp-2" title={item.name}>{item.name}</p>
          <p className="text-sm tabular-nums text-ink-2">{qty(item.quantity, item.unit)}</p>
          <StatusBadge status={item.status} className="mt-1.5" />
        </div>
      </div>
      <div className="mt-3 space-y-1 text-xs text-muted">
        <p><ExpiryText daysLeft={item.daysLeft} />{item.expiryDate && <span> · {fmtDate(item.expiryDate)}</span>}</p>
        <p>{titleCase(item.category)} · {STORAGE_LABEL[item.storageLocation] || titleCase(item.storageLocation)}{item.cost ? ` · ${money(item.cost, currency)}` : ''}</p>
        {item.flags?.includes('low_stock') && item.status !== 'low_stock' && <p className="text-info">Also low on stock</p>}
      </div>
      <div className="mt-3 border-t border-line pt-2"><ItemActions item={item} {...actions} /></div>
    </Card>
  )
}

export default function Inventory() {
  const { currency } = useAuth()
  const meta = useIngredientMeta()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()
  const [searchText, setSearchText] = useState(params.get('search') || '')
  const search = useDebounce(searchText, 300)
  const [view, setView] = useState(() => localStorage.getItem('acm-inv-view') || 'grid')
  const [showFilters, setShowFilters] = useState(false)
  const [modal, setModal] = useState({ form: false, item: null })
  const [useTarget, setUseTarget] = useState({ item: null, mode: 'consume' })

  const status = params.get('status') || ''
  const category = params.get('category') || ''
  const storage = params.get('storage') || ''
  const sort = params.get('sort') || 'expiry'
  const page = Number(params.get('page')) || 1

  const setParam = (k, v) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v); else next.delete(k)
    if (k !== 'page') next.delete('page')
    setParams(next, { replace: true })
  }

  const query = useMemo(() => ({ ...(search && { search }), ...(status && { status }), ...(category && { category }), ...(storage && { storage }), sort, page, limit: LIMIT }), [search, status, category, storage, sort, page])
  const list = useApi(() => get('/inventory', query), [JSON.stringify(query)])
  const summary = useApi(() => get('/inventory/summary'), [])
  const refreshAll = () => { list.refresh(); summary.refresh() }

  const onDelete = async (item) => {
    const ok = await confirm({ title: `Delete ${item.name}?`, message: 'This removes it from your kitchen without recording usage or waste. To track waste, use "Discard" instead.', danger: true, confirmText: 'Delete' })
    if (!ok) return
    try {
      await del(`/inventory/${item._id}`)
      toast.success(`${item.name} removed`)
      notifyChanged()
      refreshAll()
    } catch (err) { toast.error(apiError(err).message) }
  }

  const actions = {
    onUse: (item) => setUseTarget({ item, mode: 'consume' }),
    onDiscard: (item) => setUseTarget({ item, mode: 'discard' }),
    onEdit: (item) => setModal({ form: true, item }),
    onDelete,
  }
  const filtersActive = !!(status || category || storage || search)
  const clearFilters = () => { setSearchText(''); setParams({}, { replace: true }) }
  const sum = summary.data
  const items = list.data || []

  return (
    <div>
      <PageHeader eyebrow="Kitchen" title="Inventory" description="Everything in your fridge, freezer and pantry, with expiry tracking."
        actions={<>
          <Link to="/app/scan"><Button variant="secondary" icon={ScanLine}>Scan</Button></Link>
          <Button icon={Plus} onClick={() => setModal({ form: true, item: null })}>Add ingredient</Button>
        </>} />

      {/* status chips from summary */}
      <div className="mb-4 flex gap-2 overflow-x-auto no-scrollbar pb-1">
        {STATUSES.map((s) => {
          const count = s.key ? sum?.[s.key] : sum?.total
          const active = status === s.value
          return (
            <button key={s.value || 'all'} onClick={() => setParam('status', s.value)} aria-pressed={active}
              className={cx('inline-flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                active ? 'border-brand bg-brand text-brand-ink' : 'border-line-strong bg-surface text-ink-2 hover:bg-surface-2')}>
              {s.label}
              <span className={cx('rounded-full px-1.5 text-xs tabular-nums', active ? 'bg-white/20' : 'bg-surface-2 text-muted')}>{summary.loading && !sum ? '·' : count ?? 0}</span>
            </button>
          )
        })}
      </div>

      {/* toolbar */}
      <Card className="mb-5 p-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Input icon={Search} placeholder="Search ingredients..." value={searchText} onChange={(e) => { setSearchText(e.target.value); if (page !== 1) setParam('page', '') }} aria-label="Search inventory" />
            {searchText && <button onClick={() => setSearchText('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:text-ink"><X className="size-4" /></button>}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={SlidersHorizontal} className="md:hidden" onClick={() => setShowFilters((v) => !v)}>Filters</Button>
            <div className={cx('gap-2 md:flex', showFilters ? 'flex flex-1 flex-wrap' : 'hidden')}>
              <Select aria-label="Category" value={category} onChange={(e) => setParam('category', e.target.value)} placeholder="All categories" options={meta.categories.map((c) => ({ value: c, label: titleCase(c) }))} className="md:w-40" />
              <Select aria-label="Storage" value={storage} onChange={(e) => setParam('storage', e.target.value)} placeholder="All storage" options={meta.storage.map((s) => ({ value: s, label: STORAGE_LABEL[s] }))} className="md:w-36" />
              <Select aria-label="Sort by" value={sort} onChange={(e) => setParam('sort', e.target.value)} options={SORTS} className="md:w-40" />
            </div>
            <Segmented size="sm" value={view} onChange={(v) => { setView(v); localStorage.setItem('acm-inv-view', v) }}
              options={[{ value: 'grid', label: <LayoutGrid className="size-4" aria-label="Grid view" /> }, { value: 'list', label: <List className="size-4" aria-label="List view" /> }]} />
          </div>
        </div>
        {filtersActive && (
          <div className="mt-2 flex items-center justify-between text-xs text-muted">
            <span>{list.meta?.total ?? 0} matching item{list.meta?.total === 1 ? '' : 's'}</span>
            <button onClick={clearFilters} className="inline-flex items-center gap-1 font-medium text-brand hover:underline"><FilterX className="size-3.5" />Clear filters</button>
          </div>
        )}
      </Card>

      {list.error && !list.data ? <ErrorState error={list.error} onRetry={list.reload} />
        : list.loading && !list.data ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-44 rounded-2xl" />)}</div>
        ) : !items.length ? (
          <Card>
            {filtersActive ? (
              <EmptyState icon={Search} title="No matching ingredients" description="Try a different search or clear the filters." action={<Button variant="secondary" icon={FilterX} onClick={clearFilters}>Clear filters</Button>} />
            ) : (
              <EmptyState icon={Refrigerator} title="Your kitchen is empty" description="Add ingredients manually or scan a photo. We'll track expiry dates and suggest recipes that use them."
                action={<><Button icon={Plus} onClick={() => setModal({ form: true, item: null })}>Add ingredient</Button><Link to="/app/scan"><Button variant="secondary" icon={ScanLine}>Scan a photo</Button></Link></>} />
            )}
          </Card>
        ) : view === 'grid' ? (
          <div className={cx('grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 transition-opacity', list.loading && 'opacity-60')}>
            {items.map((it) => <ItemCard key={it._id} item={it} currency={currency} {...actions} />)}
          </div>
        ) : (
          <Card className={cx('overflow-hidden transition-opacity', list.loading && 'opacity-60')}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-line bg-surface-2/60 text-left text-xs font-medium text-muted">
                    <th className="px-4 py-3">Ingredient</th><th className="px-3 py-3">Quantity</th><th className="px-3 py-3">Status</th><th className="px-3 py-3">Expiry</th><th className="px-3 py-3">Storage</th><th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => (
                    <tr key={it._id} className="border-b border-line/60 last:border-0 hover:bg-surface-2/50">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3">
                          <span className="text-lg" aria-hidden>{CATEGORY_EMOJI[it.category] || '🧺'}</span>
                          <div><p className="font-medium capitalize text-ink">{it.name}</p><p className="text-xs text-muted">{titleCase(it.category)}</p></div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-ink-2">{qty(it.quantity, it.unit)}</td>
                      <td className="px-3 py-2.5"><StatusBadge status={it.status} /></td>
                      <td className="px-3 py-2.5"><ExpiryText daysLeft={it.daysLeft} />{it.expiryDate && <p className="text-xs text-muted">{fmtDate(it.expiryDate)}</p>}</td>
                      <td className="px-3 py-2.5 text-ink-2">{STORAGE_LABEL[it.storageLocation] || '-'}</td>
                      <td className="px-4 py-2.5"><ItemActions item={it} compact {...actions} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}

      <Pagination className="mt-6" page={page} pages={list.meta?.pages} onChange={(p) => { setParam('page', String(p)); window.scrollTo({ top: 0, behavior: 'smooth' }) }} />

      <ItemFormModal open={modal.form} item={modal.item} onClose={() => setModal({ form: false, item: null })} onSaved={refreshAll} />
      <UseItemModal open={!!useTarget.item} item={useTarget.item} mode={useTarget.mode} onClose={() => setUseTarget({ item: null, mode: 'consume' })} onDone={refreshAll} />
    </div>
  )
}
