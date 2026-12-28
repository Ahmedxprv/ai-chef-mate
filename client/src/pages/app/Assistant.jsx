import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import { toast } from 'sonner'
import { Send, Plus, Trash2, MessageCircleHeart, ChefHat, CalendarDays, BookOpen, Sparkles, AlertTriangle, PanelLeft, X } from 'lucide-react'
import { get, post, del, apiError, isAiUnavailable } from '../../services/api'
import { useApi } from '../../hooks/useApi'
import { useAuth } from '../../context/AuthContext'
import { Button, Card, AiUnavailable, Spinner, ErrorState, useConfirm, cx } from '../../components/ui'
import { relativeTime } from '../../utils/format'
import { useSpeechInput, useAutoRead, speak, stopSpeaking, speechInputSupported } from '../../hooks/useVoice'
import { MicButton, VoiceLangToggle, AutoReadToggle, SpeakButton } from '../../components/VoiceControls'

function Bubble({ m, id }) {
  const mine = m.role === 'user'
  return (
    <div className={cx('flex gap-3', mine && 'flex-row-reverse')}>
      {!mine && <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-forest-700 text-cream-100"><ChefHat className="size-4" /></span>}
      <div className={cx('max-w-[85%] rounded-2xl px-4 py-2.5 text-sm sm:max-w-[75%]', mine ? 'rounded-tr-md bg-brand text-brand-ink' : 'rounded-tl-md border border-line bg-surface text-ink')}>
        {mine ? <p className="whitespace-pre-wrap">{m.content}</p> : <div className="prose-chat"><ReactMarkdown>{m.content}</ReactMarkdown><SpeakButton id={id} text={m.content} /></div>}
        {m.failed && <p className="mt-1 flex items-center gap-1 text-xs opacity-90"><AlertTriangle className="size-3" />Not answered - {m.failed}</p>}
      </div>
    </div>
  )
}

export default function Assistant() {
  const confirm = useConfirm()
  const { user } = useAuth()
  const status = useApi(() => get('/assistant/status'), [])
  const convos = useApi(() => get('/assistant/conversations'), [])
  const [activeId, setActiveId] = useState(null)
  const [messages, setMessages] = useState([])
  const [loadingConvo, setLoadingConvo] = useState(false)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [unavailable, setUnavailable] = useState(null)
  const [sidebar, setSidebar] = useState(false)
  const endRef = useRef(null)
  const inputRef = useRef(null)
  const configured = status.data?.configured && !unavailable
  const [autoRead] = useAutoRead()
  const voice = useSpeechInput({
    onInterim: (t) => setText(t),
    onFinal: (t) => send(t, { spoken: true }),
    onError: (msg) => toast.error(msg),
  })
  useEffect(() => () => stopSpeaking(), []) // leaving the page stops reading aloud

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages, sending])

  const open = async (id) => {
    setSidebar(false)
    if (id === activeId) return
    setActiveId(id); setLoadingConvo(true)
    try { const { data } = await get(`/assistant/conversations/${id}`); setMessages(data.messages || []) } catch (e) { toast.error(apiError(e).message); setActiveId(null) } finally { setLoadingConvo(false) }
  }
  const newChat = () => { stopSpeaking(); setActiveId(null); setMessages([]); setSidebar(false); setTimeout(() => inputRef.current?.focus(), 50) }
  const remove = async (c) => {
    if (!(await confirm({ title: 'Delete conversation?', message: `"${c.title}" will be deleted.`, danger: true, confirmText: 'Delete' }))) return
    try { await del(`/assistant/conversations/${c._id}`); toast.success('Conversation deleted'); if (c._id === activeId) newChat(); convos.setData((xs) => xs.filter((x) => x._id !== c._id)) } catch (e) { toast.error(apiError(e).message) }
  }

  const send = async (msg, { spoken = false } = {}) => {
    const content = (msg ?? text).trim()
    if (!content || sending) return
    setText('')
    setMessages((xs) => [...xs, { role: 'user', content, _local: Date.now() }])
    setSending(true)
    try {
      const { data } = await post('/assistant/messages', { message: content, ...(activeId ? { conversationId: activeId } : {}) })
      setMessages((xs) => [...xs, data.reply])
      // A spoken question always gets a spoken answer; typed ones only when auto-read is on.
      if (autoRead || spoken) speak(data.reply.content, data.reply._id || 'reply').then((m) => m && toast.error(m))
      if (!activeId) { setActiveId(data.conversationId); convos.refresh() } else convos.refresh()
    } catch (e) {
      const info = apiError(e)
      if (isAiUnavailable(e)) setUnavailable(info.message)
      setMessages((xs) => xs.map((m, i) => (i === xs.length - 1 ? { ...m, failed: info.message } : m)))
      if (!isAiUnavailable(e)) { toast.error(info.message); setText(content) }
    } finally { setSending(false) }
  }

  const list = (
    <div className="flex h-full flex-col">
      <div className="p-3"><Button className="w-full" icon={Plus} onClick={newChat}>New chat</Button></div>
      <div className="flex-1 overflow-y-auto px-2 pb-3 scrollbar-thin">
        {convos.loading ? <div className="grid place-items-center py-8"><Spinner /></div> : convos.error ? <ErrorState error={convos.error} onRetry={convos.reload} /> : !convos.data?.length ? (
          <p className="px-3 py-6 text-center text-xs text-muted">No conversations yet.</p>
        ) : convos.data.map((c) => (
          <div key={c._id} className={cx('group flex items-center rounded-xl', c._id === activeId ? 'bg-brand-soft' : 'hover:bg-surface-2')}>
            <button onClick={() => open(c._id)} className="min-w-0 flex-1 px-3 py-2 text-left">
              <span className={cx('block truncate text-sm', c._id === activeId ? 'font-medium text-brand' : 'text-ink-2')}>{c.title}</span>
              <span className="text-[11px] text-muted">{relativeTime(c.updatedAt)}</span>
            </button>
            <button onClick={() => remove(c)} aria-label={`Delete ${c.title}`} className="mr-1 rounded-lg p-1.5 text-muted opacity-100 hover:text-critical sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100"><Trash2 className="size-3.5" /></button>
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <div className="flex h-[calc(100vh-9.5rem)] min-h-[520px] gap-5 lg:h-[calc(100vh-7rem)]">
      <Card className="hidden w-64 shrink-0 overflow-hidden md:block">{list}</Card>
      {sidebar && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-forest-950/40" onClick={() => setSidebar(false)} />
          <div className="absolute inset-y-0 left-0 w-72 bg-surface shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3"><span className="font-semibold text-ink">Conversations</span><button aria-label="Close" onClick={() => setSidebar(false)} className="rounded-lg p-1 text-muted hover:bg-surface-2"><X className="size-5" /></button></div>
            {list}
          </div>
        </div>
      )}

      <Card className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <button className="rounded-lg p-1.5 text-muted hover:bg-surface-2 md:hidden" aria-label="Show conversations" onClick={() => setSidebar(true)}><PanelLeft className="size-5" /></button>
          <span className="grid size-9 place-items-center rounded-xl bg-brand-soft text-brand"><MessageCircleHeart className="size-5" /></span>
          <div className="min-w-0">
            <h1 className="font-sans text-[15px] font-semibold text-ink">AI cooking assistant</h1>
            <p className="truncate text-xs text-muted">{configured ? 'Knows your kitchen, preferences and plan. Answers may contain mistakes.' : 'Not configured on this server'}</p>
          </div>
          {configured && (
            <div className="ml-auto flex items-center gap-1 text-muted">
              {speechInputSupported && <VoiceLangToggle className="hover:bg-surface-2 hover:text-ink" />}
              <AutoReadToggle className="hover:bg-surface-2 hover:text-ink" />
            </div>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 scrollbar-thin sm:p-6">
          {status.loading || loadingConvo ? <div className="grid h-full place-items-center"><Spinner className="size-6" /></div> : (
            <>
              {(status.data && !status.data.configured) || unavailable ? (
                <AiUnavailable title="The AI assistant isn't available" message={unavailable || undefined}>
                  <Link to="/app/recipes"><Button size="sm" icon={ChefHat}>Recipe recommendations</Button></Link>
                  <Link to="/app/planner"><Button size="sm" variant="secondary" icon={CalendarDays}>Meal planner</Button></Link>
                  <Link to="/app/recipes?tab=browse"><Button size="sm" variant="secondary" icon={BookOpen}>Browse recipes</Button></Link>
                </AiUnavailable>
              ) : null}
              {!messages.length && configured && (
                <div className="mx-auto max-w-lg pt-6 text-center">
                  <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Sparkles className="size-7" /></span>
                  <h2 className="mt-4 font-display text-2xl text-ink">Hi {user?.name?.split(' ')[0] || 'there'}, what are we cooking?</h2>
                  <p className="mt-1 text-sm text-muted">Ask about recipes, substitutions, using up ingredients or planning meals. Not medical or dietary advice.</p>
                  <div className="mt-6 flex flex-wrap justify-center gap-2">
                    {(status.data?.suggestions || []).map((s) => (
                      <button key={s} onClick={() => send(s)} className="rounded-xl border border-line-strong bg-surface px-3 py-2 text-left text-sm text-ink-2 transition hover:border-brand hover:text-brand">{s}</button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((m, i) => <Bubble key={m._id || m._local || i} id={m._id || m._local || `a-${i}`} m={m} />)}
              {sending && (
                <div className="flex gap-3" aria-live="polite" aria-label="Assistant is typing">
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-forest-700 text-cream-100"><ChefHat className="size-4" /></span>
                  <div className="flex items-center gap-1 rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-3">
                    {[0, 1, 2].map((d) => <span key={d} className="size-2 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${d * 0.15}s` }} />)}
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </>
          )}
        </div>

        <form onSubmit={(e) => { e.preventDefault(); send() }} className="border-t border-line p-3 sm:p-4">
          <div className={cx('flex items-end gap-2 rounded-2xl border border-line-strong bg-surface p-2 focus-within:border-brand', !configured && 'opacity-60')}>
            {voice.supported && configured && <MicButton listening={voice.listening} onClick={voice.toggle} disabled={sending} />}
            <textarea ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000} disabled={!configured || sending} readOnly={voice.listening}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
              placeholder={voice.listening ? 'Listening… speak now' : configured ? 'Ask anything about cooking… (Enter to send, Shift+Enter for a new line)' : 'AI assistant is not configured'}
              aria-label="Message" className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-muted/70" />
            <Button type="submit" icon={Send} disabled={!configured || !text.trim()} loading={sending} aria-label="Send message" />
          </div>
        </form>
      </Card>
    </div>
  )
}
