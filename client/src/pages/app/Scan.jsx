import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Camera, ImagePlus, Loader2, Plus, ScanLine, Upload, X, Keyboard, Info, AlertTriangle, ReceiptText } from 'lucide-react'
import { get, post, apiError, isAiUnavailable } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { AiUnavailable, AiBadge, Button, Card, CardHeader, ErrorState, PageHeader, Spinner, Tabs, cx } from '../../components/ui'
import { BulkRows, newRow, rowsToItems, notifyChanged } from '../../components/kitchen/kitchen'
import ReceiptScan from '../../components/kitchen/ReceiptScan'
import { toInputDate } from '../../utils/format'

const MAX_MB = 5
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

function ManualEntry({ rows, setRows, onSave, saving, title = 'Add ingredients manually', subtitle }) {
  return (
    <Card className="p-5">
      <CardHeader title={title} subtitle={subtitle || 'Add several items at once. Pick from suggestions to fill in category, storage and expiry automatically.'} icon={Keyboard} />
      <BulkRows rows={rows} setRows={setRows} showConfidence />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <Button variant="secondary" icon={Plus} onClick={() => setRows((r) => [...r, newRow()])}>Add another item</Button>
        <Button icon={Plus} loading={saving} onClick={onSave} disabled={!rows.some((r) => r.include && r.name.trim())}>
          Add {rows.filter((r) => r.include && r.name.trim()).length || ''} to kitchen
        </Button>
      </div>
    </Card>
  )
}

export default function Scan() {
  const navigate = useNavigate()
  const status = useApi(() => get('/recognition/status'), [])
  const configured = !!status.data?.configured
  const [params, setParams] = useSearchParams()
  const tab = ['photo', 'receipt', 'manual'].includes(params.get('tab')) ? params.get('tab') : 'photo'
  const setTab = (t) => setParams(t === 'photo' ? {} : { tab: t }, { replace: true })
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [dragging, setDragging] = useState(false)
  const [analysing, setAnalysing] = useState(false)
  const [result, setResult] = useState(null) // { isFoodImage, notes, message }
  const [scanError, setScanError] = useState(null)
  const [rows, setRows] = useState([newRow()])
  const [reviewRows, setReviewRows] = useState([])
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)
  const camRef = useRef(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const choose = (f) => {
    if (!f) return
    if (!TYPES.includes(f.type)) return toast.error('Please choose a JPEG, PNG, WebP or GIF image')
    if (f.size > MAX_MB * 1024 * 1024) return toast.error(`Image must be smaller than ${MAX_MB} MB`)
    setFile(f)
    setPreview(URL.createObjectURL(f))
    setResult(null)
    setScanError(null)
    setReviewRows([])
  }
  const reset = () => { setFile(null); setPreview(''); setResult(null); setScanError(null); setReviewRows([]) }

  const analyse = async () => {
    if (!file) return
    const fd = new FormData()
    fd.append('image', file)
    setAnalysing(true)
    setScanError(null)
    try {
      const { data, message } = await post('/recognition', fd)
      setResult({ isFoodImage: data.isFoodImage, notes: data.notes, message })
      setReviewRows((data.detections || []).map((d) => newRow({
        name: d.name, detectedAs: d.detectedAs, confidence: d.confidence, matched: d.matched,
        quantity: String(d.quantity ?? 1), unit: d.unit || 'pc', category: d.category || '', storageLocation: d.storageLocation || '',
        expiryDate: d.suggestedExpiry ? toInputDate(d.suggestedExpiry) : '', include: (d.confidence ?? 1) >= 0.4,
      })))
      if (!data.isFoodImage) toast.warning(message)
      else toast.success(message)
    } catch (err) {
      const e = apiError(err)
      setScanError(e)
      if (isAiUnavailable(err)) status.refresh()
    } finally { setAnalysing(false) }
  }

  const save = async (sourceRows, setter, source) => {
    const { items, error } = rowsToItems(sourceRows, source)
    if (error) return toast.error(error)
    setSaving(true)
    try {
      const { message } = await post('/inventory/bulk', { items })
      toast.success(message || `${items.length} ingredients added`)
      notifyChanged()
      setter(source === 'manual' ? [newRow()] : [])
      if (source === 'recognition') reset()
      navigate('/app/inventory?sort=recent')
    } catch (err) { toast.error(apiError(err).message) } finally { setSaving(false) }
  }

  const manual = <ManualEntry rows={rows} setRows={setRows} saving={saving} onSave={() => save(rows, setRows, 'manual')} />

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader eyebrow="Kitchen" title="Scan ingredients" description="Snap a photo of your groceries or your shop receipt and review what was recognised before anything is saved - or add items by hand." />

      {status.loading && !status.data ? <div className="grid h-40 place-items-center"><Spinner /></div>
        : status.error && !status.data ? <ErrorState error={status.error} onRetry={status.reload} />
        : !configured ? (
          <div className="space-y-5">
            <AiUnavailable title="Photo recognition isn't configured"
              message="No vision model is connected to this server, so photos can't be analysed. You can still add everything manually below. Administrators: set GEMINI_API_KEY (free tier) or ANTHROPIC_API_KEY on the server (see README) to enable recognition." />
            {manual}
          </div>
        ) : (
          <div className="space-y-5">
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'photo', label: 'From a photo', icon: Camera }, { value: 'receipt', label: 'From a receipt', icon: ReceiptText }, { value: 'manual', label: 'Type it in', icon: Keyboard }]} />
            {tab === 'manual' ? manual : tab === 'receipt' ? <ReceiptScan onManual={() => setTab('manual')} /> : (
              <>
                <Card className="p-5">
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <CardHeader className="mb-0" title="Upload a photo" subtitle={`JPEG, PNG, WebP or GIF up to ${MAX_MB} MB. Good lighting, one shelf or bag at a time works best.`} icon={ScanLine} />
                    <AiBadge>Vision AI</AiBadge>
                  </div>
                  {!preview ? (
                    <div onDragOver={(e) => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)}
                      onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files?.[0]) }}
                      className={cx('flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors', dragging ? 'border-brand bg-brand-soft' : 'border-line-strong bg-surface-2/40')}>
                      <span className="mb-3 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><ImagePlus className="size-7" /></span>
                      <p className="font-medium text-ink">Drag & drop a photo here</p>
                      <p className="mt-1 text-sm text-muted">or</p>
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <Button icon={Upload} onClick={() => fileRef.current?.click()}>Choose image</Button>
                        <Button variant="secondary" icon={Camera} onClick={() => camRef.current?.click()}>Take photo</Button>
                      </div>
                      <input ref={fileRef} type="file" accept={TYPES.join(',')} className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
                      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
                    </div>
                  ) : (
                    <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                      <div className="relative overflow-hidden rounded-2xl bg-surface-2">
                        <img src={preview} alt="Selected groceries" className="max-h-[360px] w-full object-contain" />
                        {analysing && <div className="absolute inset-0 grid place-items-center bg-forest-950/40 text-white"><div className="flex items-center gap-2 rounded-full bg-black/40 px-4 py-2 text-sm"><Loader2 className="size-4 animate-spin" />Analysing photo...</div></div>}
                        <button onClick={reset} disabled={analysing} aria-label="Remove photo" className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-black/50 text-white hover:bg-black/70"><X className="size-4" /></button>
                      </div>
                      <div className="flex flex-col justify-center gap-3">
                        <p className="text-sm text-ink-2">We'll identify the ingredients and estimate quantities. <strong className="font-semibold">Nothing is added until you confirm.</strong></p>
                        <div className="flex flex-wrap gap-2">
                          <Button icon={ScanLine} loading={analysing} onClick={analyse}>{result ? 'Analyse again' : 'Analyse photo'}</Button>
                          <Button variant="secondary" onClick={reset} disabled={analysing}>Choose another</Button>
                        </div>
                        {scanError && (
                          isAiUnavailable({ response: { data: { error: { code: scanError.code } } } })
                            ? <AiUnavailable title="Recognition is unavailable" message={scanError.message}><Button size="sm" variant="secondary" onClick={() => setTab('manual')}>Add manually</Button></AiUnavailable>
                            : <div className="flex items-start gap-2 rounded-xl bg-critical-soft p-3 text-sm text-critical"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{scanError.message} <button className="font-medium underline" onClick={() => setTab('manual')}>Add manually instead</button></span></div>
                        )}
                      </div>
                    </div>
                  )}
                </Card>

                {result && !result.isFoodImage && (
                  <Card className="flex items-start gap-3 p-5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><AlertTriangle className="size-[18px]" /></span>
                    <div>
                      <p className="font-medium text-ink">No food ingredients found</p>
                      <p className="mt-0.5 text-sm text-muted">{result.notes || result.message} Try another photo, or add items manually.</p>
                      <Button size="sm" variant="secondary" className="mt-3" icon={Keyboard} onClick={() => setTab('manual')}>Add manually</Button>
                    </div>
                  </Card>
                )}

                {result?.isFoodImage && (
                  <div className="space-y-3">
                    <div className="flex items-start gap-2 rounded-xl bg-info-soft p-3 text-sm text-ink-2">
                      <Info className="mt-0.5 size-4 shrink-0 text-info" />
                      <span>Review and correct the results. {status.data?.confidenceNote} Low-confidence items are unticked. Quantities and expiry dates are estimates.{result.notes ? ` ${result.notes}` : ''}</span>
                    </div>
                    <ManualEntry title={`Review detections (${reviewRows.length})`} subtitle="Edit names, quantities and dates, untick anything wrong, or add items the model missed."
                      rows={reviewRows} setRows={setReviewRows} saving={saving} onSave={() => save(reviewRows, setReviewRows, 'recognition')} />
                  </div>
                )}
              </>
            )}
          </div>
        )}
    </div>
  )
}
