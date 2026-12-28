import { useCallback, useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import ReactMarkdown from 'react-markdown'
import { X, Send, ChefHat, AlertTriangle } from 'lucide-react'
import { post, apiError } from '../../services/api'
import { useSpeechInput, speak, stopSpeaking, speechOutputSupported } from '../../hooks/useVoice'
import { MicButton, SpeakButton } from '../VoiceControls'
import { Spinner, cx } from '../ui'

/**
 * "Ask Chef" panel inside cooking mode. Questions go to the AI assistant together with what the
 * user is cooking (recipe, current step, scaled ingredients), so "what does fold mean?" or
 * "I have no butter" get an answer about THIS step. Answers to spoken questions are read aloud.
 */
export default function AskChef({ recipe, servings, step, steps, ingredients, initialQuestion, onClose }) {
  const [items, setItems] = useState([]) // { id, q, a?, error? }
  const [conversationId, setConversationId] = useState(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const asked = useRef(false)

  const isStep = step >= 0 && step < steps.length
  const stepText = isStep ? steps[step] : ''

  const ask = useCallback(async (question, { spoken = false } = {}) => {
    const q = String(question || '').trim()
    if (!q || busy) return
    const id = `chef-${Date.now()}`
    setText('')
    setItems((xs) => [...xs, { id, q }])
    setBusy(true)
    try {
      const { data } = await post('/assistant/messages', {
        message: q,
        page: 'Cooking mode',
        ...(conversationId ? { conversationId } : {}),
        cooking: {
          recipe: recipe.title.slice(0, 120),
          step: isStep ? step + 1 : 0,
          totalSteps: steps.length,
          ...(stepText ? { stepText: stepText.slice(0, 600) } : {}),
          ingredients: ingredients.slice(0, 30).map((s) => s.slice(0, 80)),
          servings,
        },
      })
      setConversationId(data.conversationId)
      setItems((xs) => xs.map((x) => (x.id === id ? { ...x, a: data.reply.content } : x)))
      if (spoken && speechOutputSupported) speak(data.reply.content, id).then((m) => m && setItems((xs) => xs.map((x) => (x.id === id ? { ...x, error: m } : x))))
    } catch (err) {
      const e = apiError(err)
      if (e.status === 404) setConversationId(null)
      setItems((xs) => xs.map((x) => (x.id === id ? { ...x, error: e.message } : x)))
    } finally { setBusy(false) }
  }, [busy, conversationId, recipe.title, isStep, step, steps.length, stepText, ingredients, servings])

  const voice = useSpeechInput({ onInterim: setText, onFinal: (t) => ask(t, { spoken: true }), onError: () => {} })

  // A question spoken hands-free ("Chef, what does fold mean?") arrives as initialQuestion.
  useEffect(() => {
    if (initialQuestion && !asked.current) { asked.current = true; ask(initialQuestion, { spoken: true }) }
  }, [initialQuestion, ask])
  useEffect(() => { if (!initialQuestion) setTimeout(() => inputRef.current?.focus(), 150) }, [initialQuestion])
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }) }, [items, busy])
  useEffect(() => () => stopSpeaking(), [])

  const firstIngredient = ingredients.find((i) => stepText.toLowerCase().includes(i.split(' ')[0].toLowerCase()))?.split(/\s\d/)[0]
  const prompts = isStep
    ? ['What does this step mean?', 'How do I know when it’s done?', firstIngredient ? `I don’t have ${firstIngredient} - what can I use?` : 'Can I make this step easier?']
    : ['Can I prepare anything in advance?', 'Which ingredients can I swap?', 'What equipment do I need?']

  return (
    <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      role="dialog" aria-label="Ask Chef" className="absolute inset-x-0 bottom-0 z-10 flex max-h-[75%] flex-col rounded-t-3xl border-t border-line bg-surface shadow-[0_-12px_40px_rgba(0,0,0,0.18)]">
      <header className="flex items-center gap-3 px-5 pb-2 pt-4">
        <span className="grid size-9 place-items-center rounded-xl bg-brand text-brand-ink"><ChefHat className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight text-ink">Ask Chef</p>
          <p className="truncate text-xs text-muted">{isStep ? `About step ${step + 1}: ${stepText}` : `About ${recipe.title}`}</p>
        </div>
        <button onClick={onClose} aria-label="Close Ask Chef" className="rounded-xl p-2 text-muted hover:bg-surface-2 hover:text-ink"><X className="size-5" /></button>
      </header>

      <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-5 py-2 scrollbar-thin">
        {items.length === 0 && (
          <div className="flex flex-wrap gap-2 py-2">
            {prompts.map((p) => <button key={p} onClick={() => ask(p)} className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-left text-sm text-ink-2 hover:border-brand hover:text-brand">{p}</button>)}
          </div>
        )}
        {items.map((x) => (
          <div key={x.id} className="space-y-2">
            <div className="flex justify-end"><p className="max-w-[85%] rounded-2xl rounded-br-md bg-brand px-3.5 py-2 text-sm text-brand-ink">{x.q}</p></div>
            {x.a && (
              <div className="prose-chat max-w-[92%] rounded-2xl rounded-bl-md bg-surface-2 px-3.5 py-2.5 text-[15px] text-ink-2">
                <ReactMarkdown>{x.a}</ReactMarkdown>
                <SpeakButton id={x.id} text={x.a} />
              </div>
            )}
            {x.error && <p className="flex items-start gap-1.5 rounded-xl bg-critical-soft px-3 py-2 text-sm text-critical"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{x.error}</p>}
          </div>
        ))}
        {busy && <div className="flex items-center gap-2 text-sm text-muted"><Spinner className="size-4" />Chef is thinking…</div>}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); ask(text) }} className="flex items-end gap-2 border-t border-line p-3 sm:px-5">
        {voice.supported && <MicButton listening={voice.listening} onClick={voice.toggle} disabled={busy} />}
        <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} readOnly={voice.listening} maxLength={500}
          placeholder={voice.listening ? 'Listening… ask your question' : 'Ask about this step…'}
          className="min-h-10 flex-1 rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-brand focus:outline-none" />
        <button type="submit" disabled={!text.trim() || busy} aria-label="Ask"
          className={cx('grid size-10 shrink-0 place-items-center rounded-xl bg-brand text-brand-ink transition hover:bg-brand-hover disabled:opacity-45')}>
          <Send className="size-4" />
        </button>
      </form>
    </motion.div>
  )
}
