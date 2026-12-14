import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ImagePlus, Loader2, Search, Trash2 } from 'lucide-react'
import { get, post, patch, apiError } from '../../services/api'
import { Button, Input, Modal, Select, Textarea, Field, SmartImage, cx } from '../ui'
import { useDebounce } from '../../hooks/useApi'
import { CATEGORY_EMOJI, qty, titleCase, toInputDate } from '../../utils/format'

/* ---------------- catalogue meta (categories / units / storage) ---------------- */
const FALLBACK_META = {
  categories: Object.keys(CATEGORY_EMOJI),
  units: ['g', 'kg', 'mg', 'oz', 'lb', 'ml', 'l', 'cup', 'tbsp', 'tsp', 'pc', 'dozen', 'clove', 'slice', 'pack', 'bunch', 'can'],
  storage: ['fridge', 'freezer', 'pantry', 'counter'],
}
let metaCache = null
let metaPromise = null
export function useIngredientMeta() {
  const [meta, setMeta] = useState(metaCache || FALLBACK_META)
  useEffect(() => {
    if (metaCache) return
    metaPromise ||= get('/ingredients/meta').then(({ data }) => (metaCache = data)).catch(() => { metaPromise = null; return FALLBACK_META })
    let alive = true
    metaPromise.then((m) => alive && setMeta(m))
    return () => { alive = false }
  }, [])
  return meta
}

export const STORAGE_LABEL = { fridge: 'Fridge', freezer: 'Freezer', pantry: 'Pantry', counter: 'Counter' }
export const notifyChanged = () => window.dispatchEvent(new CustomEvent('acm:notifications'))
const addDaysISO = (days) => toInputDate(new Date(Date.now() + days * 86400000))

/* ---------------- ingredient autocomplete ---------------- */
export function IngredientAutocomplete({ value, onChange, onPick, label = 'Ingredient', required, autoFocus, error, placeholder = 'e.g. tomato, milk, rice' }) {
  const [open, setOpen] = useState(false)
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const q = useDebounce(value, 250)
  const wrap = useRef(null)
  const [active, setActive] = useState(-1)

  useEffect(() => {
    if (!open || !q || q.trim().length < 2) { setResults([]); return }
    let alive = true
    setLoading(true)
    get('/ingredients', { q: q.trim(), limit: 8 })
      .then(({ data }) => alive && setResults(data || []))
      .catch(() => alive && setResults([]))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [q, open])

  useEffect(() => {
    const h = (e) => wrap.current && !wrap.current.contains(e.target) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const pick = (ing) => { onChange(ing.name); onPick?.(ing); setOpen(false); setActive(-1) }
  return (
    <div className="relative" ref={wrap}>
      <Input label={label} required={required} autoFocus={autoFocus} error={error} icon={Search} value={value} placeholder={placeholder} autoComplete="off"
        role="combobox" aria-expanded={open && results.length > 0} aria-autocomplete="list"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1) }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!open || !results.length) return
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)) }
          else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(results[active]) }
          else if (e.key === 'Escape') setOpen(false)
        }} />
      {open && (loading || results.length > 0) && (
        <ul role="listbox" className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-line bg-surface p-1 shadow-[var(--shadow-lift)] scrollbar-thin">
          {loading && !results.length && <li className="flex items-center gap-2 px-3 py-2 text-sm text-muted"><Loader2 className="size-4 animate-spin" />Searching...</li>}
          {results.map((r, i) => (
            <li key={r._id} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)}
                className={cx('flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-surface-2', i === active && 'bg-surface-2')}>
                <span aria-hidden>{CATEGORY_EMOJI[r.category] || '🧺'}</span>
                <span className="flex-1 truncate text-ink">{r.name}</span>
                <span className="text-xs text-muted">{titleCase(r.category)}{r.shelfLifeDays ? ` · ~${r.shelfLifeDays}d` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ---------------- add / edit inventory item ---------------- */
const emptyForm = () => ({
  name: '', category: '', quantity: '1', unit: 'pc', purchaseDate: toInputDate(new Date()), expiryDate: '',
  storageLocation: '', cost: '', lowStockThreshold: '', notes: '', imageUrl: '',
})

export function ItemFormModal({ open, onClose, item, onSaved, initialName = '' }) {
  const meta = useIngredientMeta()
  const editing = !!item?._id
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [suggestion, setSuggestion] = useState(null) // { days, date }
  const fileRef = useRef(null)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setSuggestion(null)
    if (item) {
      setForm({
        name: item.name || '', category: item.category || '', quantity: String(item.quantity ?? ''), unit: item.unit || 'pc',
        purchaseDate: toInputDate(item.purchaseDate) || '', expiryDate: toInputDate(item.expiryDate) || '', storageLocation: item.storageLocation || '',
        cost: item.cost != null ? String(item.cost) : '', lowStockThreshold: item.lowStockThreshold ? String(item.lowStockThreshold) : '', notes: item.notes || '', imageUrl: item.imageUrl || '',
      })
    } else setForm({ ...emptyForm(), name: initialName })
  }, [open, item, initialName])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }))

  const onPick = (ing) => {
    setForm((f) => {
      const next = { ...f, category: f.category || ing.category, storageLocation: f.storageLocation || ing.defaultStorage || '' }
      if (!editing && (!f.unit || f.unit === 'pc') && ing.defaultUnit && !ing.gramsPerPiece) next.unit = ing.defaultUnit
      if (ing.shelfLifeDays && !f.expiryDate) next.expiryDate = addDaysISO(ing.shelfLifeDays)
      return next
    })
    if (ing.shelfLifeDays) setSuggestion({ days: ing.shelfLifeDays, date: addDaysISO(ing.shelfLifeDays) })
  }

  const upload = async (file) => {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) return toast.error('Image is larger than 5 MB')
    const fd = new FormData()
    fd.append('image', file)
    setUploading(true)
    try {
      const { data } = await post('/inventory/upload-image', fd)
      setForm((f) => ({ ...f, imageUrl: data.url }))
    } catch (err) { toast.error(apiError(err).message) } finally { setUploading(false); if (fileRef.current) fileRef.current.value = '' }
  }

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!form.name.trim()) errs.name = 'Enter an ingredient name'
    const q = Number(form.quantity)
    if (form.quantity === '' || !Number.isFinite(q) || q < 0) errs.quantity = 'Enter a valid quantity'
    if (form.expiryDate && form.purchaseDate && form.expiryDate < form.purchaseDate) errs.expiryDate = 'Expiry is before the purchase date'
    setErrors(errs)
    if (Object.keys(errs).length) return
    const body = {
      name: form.name.trim(), quantity: q, unit: form.unit,
      ...(form.category && { category: form.category }),
      ...(form.storageLocation && { storageLocation: form.storageLocation }),
      ...(form.purchaseDate && { purchaseDate: form.purchaseDate }),
      expiryDate: form.expiryDate || null,
      cost: form.cost === '' ? null : Number(form.cost),
      lowStockThreshold: form.lowStockThreshold === '' ? 0 : Number(form.lowStockThreshold),
      notes: form.notes,
      imageUrl: form.imageUrl,
    }
    setSaving(true)
    try {
      const res = editing ? await patch(`/inventory/${item._id}`, body) : await post('/inventory', body)
      toast.success(res.message || (editing ? 'Ingredient updated' : 'Ingredient added'))
      notifyChanged()
      onSaved?.(res.data)
      onClose()
    } catch (err) {
      const ae = apiError(err)
      toast.error(ae.message)
    } finally { setSaving(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit ingredient' : 'Add ingredient'} description={editing ? undefined : 'Pick from the catalogue for automatic category, nutrition and expiry suggestions.'} size="lg"
      footer={<><Button variant="secondary" type="button" onClick={onClose}>Cancel</Button><Button type="submit" form="item-form" loading={saving}>{editing ? 'Save changes' : 'Add to kitchen'}</Button></>}>
      <form id="item-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><IngredientAutocomplete value={form.name} onChange={set('name')} onPick={onPick} required autoFocus={!editing} error={errors.name} /></div>
        <div className="grid grid-cols-[1fr_110px] gap-2">
          <Input label="Quantity" type="number" min="0" step="any" inputMode="decimal" required value={form.quantity} onChange={set('quantity')} error={errors.quantity} />
          <Select label="Unit" value={form.unit} onChange={set('unit')} options={meta.units} />
        </div>
        <Select label="Category" value={form.category} onChange={set('category')} placeholder="Auto-detect" options={meta.categories.map((c) => ({ value: c, label: `${CATEGORY_EMOJI[c] || ''} ${titleCase(c)}` }))} />
        <Input label="Purchase date" type="date" value={form.purchaseDate} onChange={set('purchaseDate')} max={toInputDate(new Date())} />
        <Field label="Expiry date" error={errors.expiryDate} hint={suggestion ? `Suggested from typical shelf life (~${suggestion.days} days). Adjust to the date on the pack.` : 'Leave empty for long-life items.'}>
          <Input type="date" value={form.expiryDate} onChange={set('expiryDate')} />
        </Field>
        <Select label="Storage" value={form.storageLocation} onChange={set('storageLocation')} placeholder="Auto-detect" options={meta.storage.map((s) => ({ value: s, label: STORAGE_LABEL[s] || titleCase(s) }))} />
        <Input label="Cost paid (optional)" type="number" min="0" step="0.01" inputMode="decimal" value={form.cost} onChange={set('cost')} hint="Recorded in your spending ledger." />
        <Input label="Low-stock alert at (optional)" type="number" min="0" step="any" value={form.lowStockThreshold} onChange={set('lowStockThreshold')} hint={`Same unit as quantity (${form.unit}). Item stays listed at zero.`} />
        <div className="sm:col-span-2">
          <Field label="Photo (optional)">
            <div className="flex items-center gap-3">
              {form.imageUrl ? <SmartImage src={form.imageUrl} alt="" className="size-16 rounded-xl" /> : <div className="grid size-16 place-items-center rounded-xl border border-dashed border-line-strong text-muted"><ImagePlus className="size-5" /></div>}
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
              <Button type="button" variant="secondary" size="sm" loading={uploading} icon={ImagePlus} onClick={() => fileRef.current?.click()}>{form.imageUrl ? 'Replace' : 'Upload'}</Button>
              {form.imageUrl && <Button type="button" variant="ghost" size="sm" icon={Trash2} onClick={() => setForm((f) => ({ ...f, imageUrl: '' }))}>Remove</Button>}
            </div>
          </Field>
        </div>
        <Textarea containerClass="sm:col-span-2" label="Notes" value={form.notes} onChange={set('notes')} maxLength={500} placeholder="Brand, opened on..., etc." className="min-h-[64px]" />
      </form>
    </Modal>
  )
}

/* ---------------- use (consume) / discard ---------------- */
export function UseItemModal({ open, onClose, item, mode = 'consume', onDone }) {
  const meta = useIngredientMeta()
  const [amount, setAmount] = useState('')
  const [unit, setUnit] = useState('')
  const [all, setAll] = useState(true)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const discard = mode === 'discard'

  useEffect(() => {
    if (open && item) { setAmount(String(item.quantity)); setUnit(item.unit); setAll(true); setReason('') }
  }, [open, item])

  if (!item) return null
  const submit = async (e) => {
    e.preventDefault()
    const q = Number(amount)
    if (!all && (!Number.isFinite(q) || q <= 0)) return toast.error('Enter a quantity greater than zero')
    setSaving(true)
    try {
      const body = discard
        ? { ...(all ? {} : { quantity: q }), ...(reason && { reason }), action: item.status === 'expired' || (item.daysLeft != null && item.daysLeft < 0) ? 'expired' : 'discarded' }
        : { ...(all ? {} : { quantity: q, unit }), ...(reason && { reason }) }
      const res = await post(`/inventory/${item._id}/${discard ? 'discard' : 'consume'}`, body)
      toast.success(discard ? `Logged ${item.name} as waste` : `Used ${all ? 'all' : qty(q, unit)} ${item.name}`)
      notifyChanged()
      onDone?.(res.data)
      onClose()
    } catch (err) { toast.error(apiError(err).message) } finally { setSaving(false) }
  }

  return (
    <Modal open={open} onClose={onClose} size="sm" title={discard ? `Discard ${item.name}` : `Use ${item.name}`}
      description={`You have ${qty(item.quantity, item.unit)}.${discard ? ' This is recorded in your waste report.' : ''}`}
      footer={<><Button variant="secondary" type="button" onClick={onClose}>Cancel</Button><Button type="submit" form="use-form" variant={discard ? 'danger' : 'primary'} loading={saving}>{discard ? 'Log as waste' : 'Record usage'}</Button></>}>
      <form id="use-form" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setAll(true)} className={cx('rounded-xl border px-3 py-2.5 text-sm font-medium', all ? 'border-brand bg-brand-soft text-brand' : 'border-line-strong text-ink-2 hover:bg-surface-2')}>All of it</button>
          <button type="button" onClick={() => setAll(false)} className={cx('rounded-xl border px-3 py-2.5 text-sm font-medium', !all ? 'border-brand bg-brand-soft text-brand' : 'border-line-strong text-ink-2 hover:bg-surface-2')}>Part of it</button>
        </div>
        {!all && (
          <div className="grid grid-cols-[1fr_110px] gap-2">
            <Input label="Amount" type="number" min="0" step="any" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
            {discard ? <Input label="Unit" value={item.unit} disabled /> : <Select label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} options={meta.units} />}
          </div>
        )}
        <Input label={discard ? 'Reason (optional)' : 'Note (optional)'} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder={discard ? 'e.g. went mouldy, forgot about it' : 'e.g. used in lunch'} />
      </form>
    </Modal>
  )
}

/* ---------------- bulk add rows (manual entry & recognition review) ---------------- */
export const newRow = (over = {}) => ({ key: Math.random().toString(36).slice(2), include: true, name: '', quantity: '1', unit: 'pc', expiryDate: '', storageLocation: '', category: '', ...over })

export function BulkRows({ rows, setRows, showConfidence, showCost, currency }) {
  const meta = useIngredientMeta()
  const update = (key, patchObj) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patchObj } : r)))
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.key} className={cx('rounded-2xl border border-line bg-surface p-3 transition-opacity', !r.include && 'opacity-55')}>
          <div className="flex items-start gap-3">
            <input type="checkbox" checked={r.include} onChange={(e) => update(r.key, { include: e.target.checked })} aria-label={`Include ${r.name || 'item'}`} className="mt-9 size-4 accent-[var(--brand)]" />
            <div className={cx('grid flex-1 gap-2', showCost ? 'sm:grid-cols-15' : 'sm:grid-cols-12')}>
              <div className="sm:col-span-4">
                <IngredientAutocomplete label="Ingredient" value={r.name} onChange={(v) => update(r.key, { name: v })}
                  onPick={(ing) => update(r.key, { category: ing.category, storageLocation: r.storageLocation || ing.defaultStorage || '', expiryDate: r.expiryDate || (ing.shelfLifeDays ? addDaysISO(ing.shelfLifeDays) : '') })} />
                {showConfidence && r.detectedAs && (
                  <p className="mt-1 text-[11px] text-muted">
                    Detected as "{r.detectedAs}"{r.confidence != null && <> · {Math.round(r.confidence * 100)}% model confidence</>}{r.matched === false && <span className="text-warning"> · not in catalogue</span>}
                  </p>
                )}
              </div>
              <Input containerClass="sm:col-span-2" label="Qty" type="number" min="0" step="any" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })} />
              <Select containerClass="sm:col-span-2" label="Unit" value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })} options={meta.units} />
              {showCost && (
                <Input containerClass="sm:col-span-2" label={`Price${currency ? ` (${currency})` : ''}`} type="number" min="0" step="0.01" inputMode="decimal" placeholder="—"
                  value={r.cost ?? ''} onChange={(e) => update(r.key, { cost: e.target.value })} />
              )}
              <Input containerClass={showCost ? 'sm:col-span-3' : 'sm:col-span-2'} label="Expiry" type="date" value={r.expiryDate} onChange={(e) => update(r.key, { expiryDate: e.target.value })} />
              <Select containerClass="sm:col-span-2" label="Storage" value={r.storageLocation} placeholder="Auto" onChange={(e) => update(r.key, { storageLocation: e.target.value })} options={meta.storage.map((s) => ({ value: s, label: STORAGE_LABEL[s] }))} />
            </div>
            <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} aria-label="Remove row" className="mt-8 rounded-lg p-1.5 text-muted hover:bg-critical-soft hover:text-critical"><Trash2 className="size-4" /></button>
          </div>
        </div>
      ))}
    </div>
  )
}

/** Validate + convert rows into the POST /inventory/bulk body. Returns { items, error }. */
export function rowsToItems(rows, source = 'manual') {
  const chosen = rows.filter((r) => r.include && r.name.trim())
  if (!chosen.length) return { error: 'Add at least one ingredient with a name' }
  if (chosen.length > 50) return { error: 'You can add up to 50 items at once' }
  for (const r of chosen) {
    const q = Number(r.quantity)
    if (!Number.isFinite(q) || q < 0) return { error: `Check the quantity for ${r.name}` }
    if (r.cost != null && r.cost !== '' && !(Number(r.cost) >= 0)) return { error: `Check the price for ${r.name}` }
  }
  return {
    items: chosen.map((r) => ({
      name: r.name.trim(), quantity: Number(r.quantity), unit: r.unit, source,
      ...(r.category && { category: r.category }),
      ...(r.storageLocation && { storageLocation: r.storageLocation }),
      ...(r.expiryDate && { expiryDate: r.expiryDate }),
      ...(r.cost != null && r.cost !== '' && { cost: Number(r.cost) }),
      ...(r.purchaseDate && { purchaseDate: r.purchaseDate }),
    })),
  }
}

