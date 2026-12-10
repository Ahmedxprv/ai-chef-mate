import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ShoppingCart, Plus, Sparkles, Trash2, Printer, ArrowLeft, Check, Pencil, CalendarDays, ListPlus, CheckCircle2 } from 'lucide-react'
import { get, post, patch, del, apiError } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Badge, Button, Card, EmptyState, ErrorState, Input, Modal, PageHeader, ProgressBar, Select, Toggle, useConfirm, cx } from '../../components/ui'
import { EstimateNote } from '../../components/shared'
import { IngredientAutocomplete, useIngredientMeta, notifyChanged } from '../../components/kitchen/kitchen'
import { CATEGORY_EMOJI, fmtDate, money, qty, titleCase } from '../../utils/format'

function ListsIndex() {
  const navigate = useNavigate()
  const { currency } = useAuth()
  const lists = useApi(() => get('/grocery-lists', { limit: 50 }), [])
  const current = useApi(() => get('/meal-plans/current'), [])
  const [busy, setBusy] = useState('')

  const fromPlan = async () => {
    setBusy('plan')
    try {
      const { data, message } = await post('/grocery-lists/from-plan', { mealPlanId: current.data._id })
      toast.success(message)
      navigate(`/app/grocery/${data._id}`)
    } catch (err) { toast.error(apiError(err).message) } finally { setBusy('') }
  }
  const blank = async () => {
    setBusy('blank')
    try {
      const { data } = await post('/grocery-lists', { name: `Shopping list - ${fmtDate(new Date())}` })
      navigate(`/app/grocery/${data._id}`)
    } catch (err) { toast.error(apiError(err).message) } finally { setBusy('') }
  }
  const plan = current.data

  return (
    <div>
      <PageHeader eyebrow="Cook & plan" title="Grocery lists" description="Lists built from your meal plan only include what you don't already have. Costs are estimates."
        actions={<>
          <Button variant="secondary" icon={ListPlus} loading={busy === 'blank'} onClick={blank}>New empty list</Button>
          <Button icon={Sparkles} loading={busy === 'plan'} disabled={!plan} onClick={fromPlan} title={plan ? undefined : 'Create a meal plan first'}>From meal plan</Button>
        </>} />
      {!current.loading && !plan && (
        <Card className="mb-5 flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <CalendarDays className="size-5 shrink-0 text-brand" />
          <p className="flex-1 text-sm text-ink-2">You don't have an active meal plan. Generate one to build a shopping list automatically.</p>
          <Link to="/app/planner"><Button size="sm" variant="soft">Open planner</Button></Link>
        </Card>
      )}
      {lists.error ? <ErrorState error={lists.error} onRetry={lists.reload} />
        : lists.loading && !lists.data ? <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton h-36 rounded-2xl" />)}</div>
        : !lists.data?.length ? (
          <Card><EmptyState icon={ShoppingCart} title="No shopping lists yet" description="Create one from your meal plan, or start an empty list and add items yourself."
            action={<><Button icon={Sparkles} disabled={!plan} onClick={fromPlan} loading={busy === 'plan'}>From meal plan</Button><Button variant="secondary" icon={ListPlus} onClick={blank} loading={busy === 'blank'}>Empty list</Button></>} /></Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {lists.data.map((l) => {
              const count = l.items?.length || 0
              return (
                <Link key={l._id} to={`/app/grocery/${l._id}`} className="card block p-5 transition-all hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)]">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-medium text-ink line-clamp-2">{l.name}</p>
                    {l.status === 'completed' ? <Badge tone="good" icon={CheckCircle2}>Done</Badge> : <Badge tone="brand">Active</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-muted">Created {fmtDate(l.createdAt)}{l.mealPlan ? ' · from meal plan' : ''}</p>
                  <ProgressBar className="mt-4" value={l.purchasedCount || 0} max={count || 1} label={`${l.purchasedCount || 0} of ${count} bought`} />
                  <p className="mt-3 text-sm text-ink-2">~{money(l.estimatedTotal || 0, l.currency || currency)} <EstimateNote>estimated</EstimateNote></p>
                </Link>
              )
            })}
          </div>
        )}
    </div>
  )
}

function ListDetail({ id }) {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const meta = useIngredientMeta()
  const { data: list, loading, error, reload, setData } = useApi(() => get(`/grocery-lists/${id}`), [id])
  const [addToInventory, setAddToInventory] = useState(true)
  const [pending, setPending] = useState({})
  const [newItem, setNewItem] = useState({ name: '', quantity: '1', unit: 'pc', category: '' })
  const [adding, setAdding] = useState(false)
  const [edit, setEdit] = useState(null)

  const groups = useMemo(() => {
    const g = {}
    for (const it of list?.items || []) (g[it.category || 'other'] ||= []).push(it)
    return Object.entries(g).sort(([a], [b]) => a.localeCompare(b)).map(([cat, items]) => [cat, items.sort((x, y) => Number(x.purchased) - Number(y.purchased) || x.name.localeCompare(y.name))])
  }, [list])

  if (loading && !list) return <div className="space-y-4"><div className="skeleton h-10 w-64" /><div className="skeleton h-72 rounded-2xl" /></div>
  if (error && !list) return <ErrorState error={error} onRetry={reload} />
  const items = list.items || []
  const bought = items.filter((i) => i.purchased).length
  const total = items.reduce((s, i) => s + (i.estimatedCost || 0), 0)
  const remaining = items.filter((i) => !i.purchased).reduce((s, i) => s + (i.estimatedCost || 0), 0)

  const updateItem = async (item, body) => {
    setPending((p) => ({ ...p, [item._id]: true }))
    try {
      const { data, message } = await patch(`/grocery-lists/${id}/items/${item._id}`, body)
      setData(data.list)
      if (body.purchased !== undefined) { toast.success(body.purchased && !body.addToInventory ? 'Marked as purchased' : message); notifyChanged() }
    } catch (err) { toast.error(apiError(err).message) } finally { setPending((p) => ({ ...p, [item._id]: false })) }
  }
  const togglePurchased = (item) => updateItem(item, { purchased: !item.purchased, addToInventory })
  const removeItem = async (item) => {
    if (item.purchased && item.inventoryItem && !(await confirm({ title: `Remove ${item.name}?`, message: 'It stays in your kitchen inventory. Only the list entry is removed.', confirmText: 'Remove' }))) return
    try { const { data } = await del(`/grocery-lists/${id}/items/${item._id}`); setData(data) } catch (err) { toast.error(apiError(err).message) }
  }
  const addItem = async (e) => {
    e.preventDefault()
    const q = Number(newItem.quantity)
    if (!newItem.name.trim()) return toast.error('Enter an item name')
    if (!Number.isFinite(q) || q < 0) return toast.error('Enter a valid quantity')
    setAdding(true)
    try {
      const { data } = await post(`/grocery-lists/${id}/items`, { name: newItem.name.trim(), quantity: q, unit: newItem.unit, ...(newItem.category && { category: newItem.category }) })
      setData(data)
      setNewItem({ name: '', quantity: '1', unit: 'pc', category: '' })
    } catch (err) { toast.error(apiError(err).message) } finally { setAdding(false) }
  }
  const deleteList = async () => {
    if (!(await confirm({ title: 'Delete this list?', message: 'Items already added to your kitchen stay there.', danger: true, confirmText: 'Delete list' }))) return
    try { await del(`/grocery-lists/${id}`); toast.success('Shopping list deleted'); navigate('/app/grocery') } catch (err) { toast.error(apiError(err).message) }
  }
  const saveEdit = async (e) => {
    e.preventDefault()
    const q = Number(edit.quantity)
    if (!Number.isFinite(q) || q < 0) return toast.error('Enter a valid quantity')
    await updateItem(edit.item, { quantity: q, unit: edit.unit, note: edit.note })
    setEdit(null)
  }

  return (
    <div className="print:text-black">
      <Link to="/app/grocery" className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-ink print:hidden"><ArrowLeft className="size-4" />All lists</Link>
      <PageHeader title={list.name} description={`${bought} of ${items.length} items bought${list.mealPlan ? ' · built from your meal plan' : ''}`}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          <Button variant="secondary" icon={Printer} onClick={() => window.print()}>Print</Button>
          <Button variant="danger-soft" icon={Trash2} onClick={deleteList}>Delete</Button>
        </div>} />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card className="p-4 print:hidden">
            <form onSubmit={addItem} className="grid gap-2 sm:grid-cols-[1fr_90px_100px_auto] sm:items-end">
              <IngredientAutocomplete label="Add item" value={newItem.name} onChange={(v) => setNewItem((n) => ({ ...n, name: v }))} onPick={(ing) => setNewItem((n) => ({ ...n, category: ing.category, unit: ing.gramsPerPiece ? 'pc' : ing.defaultUnit || n.unit }))} placeholder="e.g. olive oil" />
              <Input label="Qty" type="number" min="0" step="any" value={newItem.quantity} onChange={(e) => setNewItem((n) => ({ ...n, quantity: e.target.value }))} />
              <Select label="Unit" value={newItem.unit} onChange={(e) => setNewItem((n) => ({ ...n, unit: e.target.value }))} options={meta.units} />
              <Button type="submit" icon={Plus} loading={adding}>Add</Button>
            </form>
          </Card>

          {!items.length ? (
            <Card><EmptyState compact icon={ShoppingCart} title="This list is empty" description={list.mealPlan ? 'You already have everything this meal plan needs.' : 'Add items above.'} /></Card>
          ) : groups.map(([cat, its]) => (
            <Card key={cat} className="overflow-hidden break-inside-avoid">
              <div className="flex items-center gap-2 border-b border-line bg-surface-2/50 px-4 py-2.5">
                <span aria-hidden>{CATEGORY_EMOJI[cat] || '🧺'}</span>
                <h3 className="text-sm font-semibold text-ink">{titleCase(cat)}</h3>
                <span className="text-xs text-muted">{its.filter((i) => i.purchased).length}/{its.length}</span>
              </div>
              <ul>
                {its.map((it) => (
                  <li key={it._id} className="flex items-center gap-3 border-b border-line/60 px-4 py-2.5 last:border-0">
                    <button onClick={() => togglePurchased(it)} disabled={pending[it._id]} role="checkbox" aria-checked={it.purchased} aria-label={`${it.purchased ? 'Unmark' : 'Mark'} ${it.name} as purchased`}
                      className={cx('grid size-6 shrink-0 place-items-center rounded-lg border-2 transition-colors', it.purchased ? 'border-brand bg-brand text-brand-ink' : 'border-line-strong hover:border-brand', pending[it._id] && 'opacity-50')}>
                      {it.purchased && <Check className="size-4" />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={cx('capitalize text-ink', it.purchased && 'text-muted line-through')}>{it.name}</p>
                      <p className="text-xs text-muted">{qty(it.quantity, it.unit)}{it.note ? ` · ${it.note}` : ''}{it.manual ? ' · added by you' : ''}</p>
                    </div>
                    <span className="text-sm tabular-nums text-ink-2">{it.estimatedCost ? `~${money(it.estimatedCost, list.currency)}` : '-'}</span>
                    <button onClick={() => setEdit({ item: it, quantity: String(it.quantity), unit: it.unit, note: it.note || '' })} aria-label={`Edit ${it.name}`} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink print:hidden"><Pencil className="size-4" /></button>
                    <button onClick={() => removeItem(it)} aria-label={`Remove ${it.name}`} className="rounded-lg p-1.5 text-muted hover:bg-critical-soft hover:text-critical print:hidden"><Trash2 className="size-4" /></button>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <Card className="p-5">
            <p className="text-sm font-medium text-muted">Estimated total</p>
            <p className="mt-1 font-display text-3xl tabular-nums text-ink">{money(total, list.currency)}</p>
            <p className="mt-1 text-xs text-muted">Still to buy: {money(remaining, list.currency)}</p>
            <ProgressBar className="mt-4" value={bought} max={items.length || 1} label="Progress" showValue={`${bought}/${items.length}`} />
            <p className="mt-4 text-[11px] leading-relaxed text-muted">Prices come from the editable ingredient price database, not live store prices. <Link to="/app/settings/prices" className="text-brand hover:underline print:hidden">Edit prices</Link></p>
          </Card>
          <Card className="p-5 print:hidden">
            <Toggle checked={addToInventory} onChange={setAddToInventory} label="Add to kitchen when bought" description="Ticking an item adds it to your inventory with an estimated expiry and logs the expense." />
          </Card>
        </aside>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit ? `Edit ${edit.item.name}` : ''} size="sm"
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button type="submit" form="edit-item" loading={edit && pending[edit.item._id]}>Save</Button></>}>
        {edit && (
          <form id="edit-item" onSubmit={saveEdit} className="space-y-3">
            <div className="grid grid-cols-[1fr_110px] gap-2">
              <Input label="Quantity" type="number" min="0" step="any" value={edit.quantity} onChange={(e) => setEdit({ ...edit, quantity: e.target.value })} />
              <Select label="Unit" value={edit.unit} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} options={meta.units} />
            </div>
            <Input label="Note" value={edit.note} maxLength={200} onChange={(e) => setEdit({ ...edit, note: e.target.value })} placeholder="e.g. brand, size" />
          </form>
        )}
      </Modal>
    </div>
  )
}

export default function Grocery() {
  const { id } = useParams()
  return id ? <ListDetail id={id} /> : <ListsIndex />
}
