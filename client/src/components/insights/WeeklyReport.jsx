import { useState } from 'react'
import { toast } from 'sonner'
import { Sparkles, RefreshCw, Trophy, Eye, Lightbulb, Target, Wallet, Recycle, ChefHat, Dumbbell, Clock, CalendarRange } from 'lucide-react'
import { get, post, apiError, isAiUnavailable } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { AiBadge, Button, Card, Segmented, Skeleton, cx } from '../ui'
import { SpeakButton } from '../VoiceControls'
import { money, fmtDate } from '../../utils/format'

function Tile({ icon: Icon, label, value, sub, tone = 'brand' }) {
  const tones = { brand: 'bg-brand-soft text-brand', warm: 'bg-warm-soft text-warm', good: 'bg-good-soft text-good', info: 'bg-info-soft text-info' }
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-surface-2 p-3">
      <span className={cx('grid size-9 shrink-0 place-items-center rounded-xl', tones[tone])}><Icon className="size-[18px]" /></span>
      <div className="min-w-0">
        <p className="text-[11px] text-muted">{label}</p>
        <p className="truncate font-semibold tabular-nums text-ink">{value}</p>
        {sub && <p className="truncate text-[11px] text-muted">{sub}</p>}
      </div>
    </div>
  )
}

function Column({ icon: Icon, title, items, tone, empty }) {
  return (
    <div>
      <p className={cx('mb-2 flex items-center gap-1.5 text-sm font-semibold', tone)}><Icon className="size-4" />{title}</p>
      {items.length ? <ul className="space-y-1.5 text-sm text-ink-2">{items.map((t) => <li key={t} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-current opacity-40" />{t}</li>)}</ul>
        : <p className="text-sm text-muted">{empty}</p>}
    </div>
  )
}

const speakable = (r) => [r.headline, r.summary, ...r.wins, ...r.watch, ...r.tips.map((t) => `${t.title}. ${t.detail}`), r.next_week_focus].join('. ')

/**
 * Weekly AI report. The numbers are computed by the server from the user's own records and
 * shown as-is; the AI only writes the commentary and tips from those numbers (on request).
 */
export default function WeeklyReport() {
  const [language, setLanguage] = useState('en')
  const { data, loading, setData } = useApi(() => get('/insights/weekly', { language }), [language])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const generate = async (refresh = false) => {
    setBusy(true); setError(null)
    try {
      const { data: d } = await post('/insights/weekly', { refresh, language })
      setData(d)
    } catch (err) {
      const e = apiError(err)
      setError({ ...e, unavailable: isAiUnavailable(err) })
      if (!isAiUnavailable(err)) toast.error(e.message)
    } finally { setBusy(false) }
  }

  if (loading && !data) return <Skeleton className="h-56" />
  if (!data) return null
  const f = data.facts
  const w = f.week
  const m = (v) => money(v, f.currency)
  const r = data.report

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-gradient-to-r from-brand-soft/70 to-transparent px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-2xl bg-brand text-brand-ink"><Sparkles className="size-5" /></span>
          <div>
            <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">Your week, by AI <AiBadge /></h2>
            <p className="flex items-center gap-1 text-xs text-muted"><CalendarRange className="size-3" />{fmtDate(f.from)} – {fmtDate(f.to)}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented value={language} onChange={setLanguage} options={[{ value: 'en', label: 'English' }, { value: 'roman_urdu', label: 'Roman Urdu' }]} />
          {data.configured && (r
            ? <Button size="sm" variant="secondary" icon={RefreshCw} loading={busy} onClick={() => generate(true)}>Refresh</Button>
            : <Button size="sm" icon={Sparkles} loading={busy} onClick={() => generate(false)}>Write my report</Button>)}
        </div>
      </div>

      <div className="space-y-5 p-5">
        {/* real numbers - always shown */}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <Tile icon={Wallet} label="Spent" value={m(w.spent)}
            sub={f.budget.used != null ? `${f.budget.used}% of ${m(f.budget.weekly)} budget` : f.change.spent != null ? `${f.change.spent > 0 ? '+' : ''}${f.change.spent}% vs last week` : 'No budget set'} />
          <Tile icon={Recycle} tone="warm" label="Food used / wasted" value={`${w.itemsUsed} / ${w.itemsWasted}`} sub={w.wasteRate != null ? `${w.wasteRate}% waste rate` : 'Nothing logged'} />
          <Tile icon={ChefHat} tone="good" label="Meals cooked" value={w.mealsCooked} sub={f.change.mealsCooked ? `${f.change.mealsCooked > 0 ? '+' : ''}${f.change.mealsCooked} vs last week` : 'Same as last week'} />
          <Tile icon={Dumbbell} tone="info" label="Avg protein / day" value={w.avgProtein != null ? `${w.avgProtein} g` : '—'} sub={w.avgProtein != null ? `Target ${f.targets.protein} g · ${w.nutritionDaysLogged} day${w.nutritionDaysLogged === 1 ? '' : 's'} logged` : 'No meals logged'} />
          <Tile icon={Clock} tone="warm" label="Expiring soon" value={f.inventory.expiringSoon.length} sub={f.inventory.expiringSoon.slice(0, 3).map((i) => i.name).join(', ') || 'Nothing urgent'} />
        </div>
        {w.spentEstimatedShare > 0 && <p className="-mt-2 text-[11px] text-muted">{w.spentEstimatedShare}% of this week&apos;s spending is estimated from the price database (not from receipts).</p>}

        {/* AI commentary */}
        {r ? (
          <div className="space-y-4">
            <div>
              <p className="font-display text-2xl leading-tight text-ink">{r.headline}</p>
              <p className="mt-1.5 max-w-3xl text-[15px] text-ink-2">{r.summary}</p>
              <SpeakButton id="weekly-report" text={speakable(r)} />
            </div>
            <div className="grid gap-5 md:grid-cols-3">
              <Column icon={Trophy} title="Wins" items={r.wins} tone="text-good" empty="Keep going - wins show up as you log more." />
              <Column icon={Eye} title="Watch" items={r.watch} tone="text-warm" empty="Nothing worrying this week." />
              <div>
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-brand"><Lightbulb className="size-4" />Tips for next week</p>
                <ol className="space-y-2 text-sm">
                  {r.tips.map((t, i) => <li key={t.title} className="rounded-xl bg-surface-2 p-2.5"><p className="font-medium text-ink">{i + 1}. {t.title}</p><p className="text-ink-2">{t.detail}</p></li>)}
                </ol>
              </div>
            </div>
            {r.next_week_focus && (
              <p className="flex items-start gap-2 rounded-2xl bg-brand-soft px-4 py-3 text-sm text-brand"><Target className="mt-0.5 size-4 shrink-0" /><span><b>Focus next week:</b> {r.next_week_focus}</span></p>
            )}
            <p className="text-[11px] text-muted">Written by AI from the numbers above{data.generatedAt ? ` · ${new Date(data.generatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}. General guidance, not medical advice.</p>
          </div>
        ) : !data.configured || error?.unavailable ? (
          <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">The written AI report needs an AI provider on the server (GEMINI_API_KEY or ANTHROPIC_API_KEY). The numbers above are always available.</p>
        ) : (
          <p className="rounded-xl border border-dashed border-line p-4 text-sm text-muted">
            {f.hasData ? 'Tap “Write my report” and the AI will turn these numbers into a short review with three tips for next week.' : 'Not much was logged this week yet - the report gets more useful as you add groceries, cook and log meals. You can still generate one.'}
          </p>
        )}
      </div>
    </Card>
  )
}
