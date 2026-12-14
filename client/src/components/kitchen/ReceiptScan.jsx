import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Camera, Upload, X, Loader2, ReceiptText, AlertTriangle, Info, Plus, Store, CalendarDays, Ban } from 'lucide-react'
import { post, apiError, isAiUnavailable } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { AiBadge, AiUnavailable, Button, Card, CardHeader, cx } from '../ui'
import { BulkRows, newRow, rowsToItems, notifyChanged } from './kitchen'
import { money, toInputDate } from '../../utils/format'

const MAX_MB = 5
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

/**
 * Grocery receipt -> inventory + spending. The AI reads the receipt; the user reviews every
 * line (name, quantity, price, expiry) before anything is saved. Prices come from the receipt
 * itself - a price that could not be read stays empty and is not added to spending.
 */
export default function ReceiptScan({ onManual }) {
  const navigate = useNavigate()
  const { currency } = useAuth()
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [rows, setRows] = useState([])
  const fileRef = useRef(null)
  const camRef = useRef(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const choose = (f) => {
    if (!f) return
    if (!TYPES.includes(f.type)) return toast.error('Please choose a JPEG, PNG, WebP or GIF image')
    if (f.size > MAX_MB * 1024 * 1024) return toast.error(`Image must be smaller than ${MAX_MB} MB`)
    setFile(f); setPreview(URL.createObjectURL(f)); setResult(null); setError(null); setRows([])
  }
  const reset = () => { setFile(null); setPreview(''); setResult(null); setError(null); setRows([]) }

  const read = async () => {
    if (!file) return
    const fd = new FormData()
    fd.append('image', file)
    setBusy(true); setError(null)
    try {
      const { data, message } = await post('/recognition/receipt', fd)
      setResult({ ...data, message })
      const purchaseDate = data.date ? toInputDate(data.date) : ''
      setRows(data.items.filter((i) => i.isFood).map((i) => newRow({
        name: i.name, detectedAs: i.detectedAs, matched: i.matched,
        quantity: String(i.quantity ?? 1), unit: i.unit || 'pc', category: i.category || '', storageLocation: i.storageLocation || '',
        expiryDate: i.suggestedExpiry ? toInputDate(i.suggestedExpiry) : '', cost: i.cost == null ? '' : String(i.cost), purchaseDate,
      })))
      if (data.isReceipt) toast.success(message); else toast.warning(message)
    } catch (err) {
      setError({ ...apiError(err), unavailable: isAiUnavailable(err) })
    } finally { setBusy(false) }
  }

  const nonFood = useMemo(() => (result?.items || []).filter((i) => !i.isFood), [result])
  const selectedTotal = rows.filter((r) => r.include && r.name.trim() && r.cost !== '').reduce((a, r) => a + (Number(r.cost) || 0), 0)
  const noPrice = rows.filter((r) => r.include && r.name.trim() && r.cost === '').length

  const save = async () => {
    const { items, error: err } = rowsToItems(rows, 'receipt')
    if (err) return toast.error(err)
    setSaving(true)
    try {
      const { message } = await post('/inventory/bulk', { items })
      toast.success(`${message || 'Items added'}${selectedTotal ? ` · ${money(selectedTotal, currency)} added to your spending` : ''}`)
      notifyChanged()
      reset()
      navigate('/app/inventory?sort=recent')
    } catch (e) { toast.error(apiError(e).message) } finally { setSaving(false) }
  }

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <CardHeader className="mb-0" title="Scan a grocery receipt" subtitle="Lay the receipt flat in good light. Long receipts: one photo of the whole thing, or scan it in parts." icon={ReceiptText} />
          <AiBadge>Vision AI</AiBadge>
        </div>
        {!preview ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-line-strong bg-surface-2/40 px-6 py-12 text-center"
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files?.[0]) }}>
            <span className="mb-3 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><ReceiptText className="size-7" /></span>
            <p className="font-medium text-ink">Add a photo of your shop receipt</p>
            <p className="mt-1 max-w-md text-sm text-muted">We read each item and the price you paid, add the food to your kitchen and record the real spending.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button icon={Upload} onClick={() => fileRef.current?.click()}>Choose image</Button>
              <Button variant="secondary" icon={Camera} onClick={() => camRef.current?.click()}>Take photo</Button>
            </div>
            <input ref={fileRef} type="file" accept={TYPES.join(',')} className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
            <div className="relative overflow-hidden rounded-2xl bg-surface-2">
              <img src={preview} alt="Receipt" className="max-h-[420px] w-full object-contain" />
              {busy && <div className="absolute inset-0 grid place-items-center bg-forest-950/40 text-white"><div className="flex items-center gap-2 rounded-full bg-black/40 px-4 py-2 text-sm"><Loader2 className="size-4 animate-spin" />Reading receipt...</div></div>}
              <button onClick={reset} disabled={busy} aria-label="Remove photo" className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-black/50 text-white hover:bg-black/70"><X className="size-4" /></button>
            </div>
            <div className="flex flex-col justify-center gap-3">
              {result?.isReceipt ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Fact icon={Store} label="Shop" value={result.store || 'Not printed'} />
                  <Fact icon={CalendarDays} label="Date" value={result.date ? new Date(result.date).toLocaleDateString() : 'Today (not readable)'} />
                  <Fact label="Receipt total" value={result.total != null ? money(result.total, result.currency || currency) : 'Not readable'} />
                  <Fact label="Lines add up to" value={money(result.itemsTotal, result.currency || currency)} />
                </div>
              ) : (
                <p className="text-sm text-ink-2">The AI reads every line and the printed price. <strong className="font-semibold">Nothing is saved until you confirm.</strong></p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button icon={ReceiptText} loading={busy} onClick={read}>{result ? 'Read again' : 'Read receipt'}</Button>
                <Button variant="secondary" onClick={reset} disabled={busy}>Choose another</Button>
              </div>
              {error && (error.unavailable
                ? <AiUnavailable title="Receipt scanning is unavailable" message={error.message}><Button size="sm" variant="secondary" onClick={onManual}>Add manually</Button></AiUnavailable>
                : <div className="flex items-start gap-2 rounded-xl bg-critical-soft p-3 text-sm text-critical"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{error.message}</span></div>)}
            </div>
          </div>
        )}
      </Card>

      {result && !result.isReceipt && (
        <Card className="flex items-start gap-3 p-5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><AlertTriangle className="size-[18px]" /></span>
          <div>
            <p className="font-medium text-ink">This doesn&apos;t look like a receipt</p>
            <p className="mt-0.5 text-sm text-muted">{result.notes || result.message}</p>
          </div>
        </Card>
      )}

      {result?.isReceipt && (
        <div className="space-y-3">
          {result.warnings.map((w) => (
            <div key={w.message} className={cx('flex items-start gap-2 rounded-xl p-3 text-sm', w.severity === 'warning' ? 'bg-warning-soft/70 text-ink-2' : 'bg-info-soft text-ink-2')}>
              {w.severity === 'warning' ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" /> : <Info className="mt-0.5 size-4 shrink-0 text-info" />}<span>{w.message}</span>
            </div>
          ))}
          <Card className="p-5">
            <CardHeader title={`Review items (${rows.length})`} subtitle="Prices are copied from the receipt. Fix anything misread, untick what you don't want in your kitchen. Expiry dates are suggestions." icon={ReceiptText} />
            <BulkRows rows={rows} setRows={setRows} showConfidence showCost currency={currency} />
            {nonFood.length > 0 && (
              <div className="mt-4 rounded-xl bg-surface-2 p-3 text-sm">
                <p className="flex items-center gap-1.5 font-medium text-ink-2"><Ban className="size-4 text-muted" />Not food - not added ({nonFood.length})</p>
                <p className="mt-1 text-muted">{nonFood.map((i) => `${i.detectedAs}${i.cost != null ? ` (${i.cost})` : ''}`).join(' · ')}</p>
              </div>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm">
                <p className="text-ink">Spending to record: <strong className="tabular-nums">{money(selectedTotal, currency)}</strong></p>
                {noPrice > 0 && <p className="text-xs text-muted">{noPrice} item{noPrice > 1 ? 's' : ''} without a price will be added to the kitchen but not to spending.</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" icon={Plus} onClick={() => setRows((r) => [...r, newRow({ purchaseDate: r[0]?.purchaseDate || '', cost: '' })])}>Add a line</Button>
                <Button icon={Plus} loading={saving} onClick={save} disabled={!rows.some((r) => r.include && r.name.trim())}>
                  Add {rows.filter((r) => r.include && r.name.trim()).length || ''} to kitchen
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}

function Fact({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2">
      <p className="flex items-center gap-1 text-[11px] text-muted">{Icon && <Icon className="size-3" />}{label}</p>
      <p className="truncate text-sm font-semibold text-ink">{value}</p>
    </div>
  )
}
