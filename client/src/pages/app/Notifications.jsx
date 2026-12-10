import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import { Bell, CheckCheck, Check, Trash2, Clock, AlertTriangle, PackageMinus, Wallet, Info, ArrowRight } from 'lucide-react'
import { Button, Card, EmptyState, ErrorState, PageHeader, Pagination, Segmented, Skeleton, IconButton, useConfirm, cx } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { apiError, del, get, patch, post } from '../../services/api'
import { relativeTime } from '../../utils/format'

const ICON = { expiry: Clock, expired: AlertTriangle, low_stock: PackageMinus, budget: Wallet, system: Info }
const TONE = { expiry: 'bg-warning-soft text-warning', expired: 'bg-critical-soft text-critical', low_stock: 'bg-info-soft text-info', budget: 'bg-warm-soft text-warm', system: 'bg-brand-soft text-brand' }
const TYPE_LABEL = { expiry: 'Expiring soon', expired: 'Expired', low_stock: 'Low stock', budget: 'Budget', system: 'System' }
const LIMIT = 15

const notifyBell = () => window.dispatchEvent(new CustomEvent('acm:notifications'))

export default function Notifications() {
  const navigate = useNavigate()
  const confirm = useConfirm()
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [busyAll, setBusyAll] = useState(false)
  const { data, meta, loading, error, reload, refresh, setData } = useApi(
    () => get('/notifications', { page, limit: LIMIT, unread: filter === 'unread' ? 'true' : undefined }), [page, filter],
  )
  const unread = meta?.unread ?? 0
  const pages = meta?.pages ?? (meta?.total ? Math.ceil(meta.total / LIMIT) : 1)

  const changeFilter = (f) => { setFilter(f); setPage(1) }

  const markRead = async (n) => {
    try {
      await patch(`/notifications/${n._id}/read`)
      setData((xs) => xs.map((x) => (x._id === n._id ? { ...x, read: true } : x)))
      refresh()
      notifyBell()
    } catch (err) { toast.error(apiError(err).message) }
  }

  const open = async (n) => {
    if (!n.read) { patch(`/notifications/${n._id}/read`).then(notifyBell).catch(() => {}) }
    if (n.link) navigate(n.link)
    else if (!n.read) refresh()
  }

  const remove = async (n) => {
    try {
      await del(`/notifications/${n._id}`)
      setData((xs) => xs.filter((x) => x._id !== n._id))
      toast.success('Notification deleted')
      if (data.length === 1 && page > 1) setPage(page - 1)
      else refresh()
      notifyBell()
    } catch (err) { toast.error(apiError(err).message) }
  }

  const readAll = async () => {
    if (unread > 5 && !(await confirm({ title: 'Mark all as read?', message: `${unread} unread notifications will be marked as read.`, confirmText: 'Mark all read' }))) return
    setBusyAll(true)
    try {
      const { message } = await post('/notifications/read-all')
      toast.success(message || 'All caught up')
      setPage(1)
      reload()
      notifyBell()
    } catch (err) { toast.error(apiError(err).message) } finally { setBusyAll(false) }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Notifications" description="Expiry, low-stock and budget alerts from your kitchen."
        actions={<Button variant="secondary" icon={CheckCheck} onClick={readAll} loading={busyAll} disabled={!unread}>Mark all read</Button>} />

      <div className="mb-4 flex items-center justify-between gap-3">
        <Segmented value={filter} onChange={changeFilter} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: `Unread${unread ? ` (${unread})` : ''}` }]} />
        {meta?.total != null && <span className="text-sm text-muted">{meta.total} total</span>}
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="divide-y divide-line">{Array.from({ length: 5 }, (_, i) => <div key={i} className="flex gap-3 p-4"><Skeleton className="size-10 rounded-xl" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/2" /><Skeleton className="h-3 w-3/4" /></div></div>)}</div>
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : !data?.length ? (
          <EmptyState icon={Bell} title={filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            description={filter === 'unread' ? "You're all caught up." : 'We will let you know when food is about to expire or running low.'}
            action={filter === 'unread' ? <Button variant="secondary" onClick={() => changeFilter('all')}>Show all</Button> : null} />
        ) : (
          <ul className="divide-y divide-line">
            <AnimatePresence initial={false}>
              {data.map((n) => {
                const Icon = ICON[n.type] || Info
                return (
                  <motion.li key={n._id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, height: 0 }}
                    className={cx('group flex gap-3 p-4 transition-colors', !n.read && 'bg-brand-soft/35')}>
                    <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', TONE[n.type])}><Icon className="size-[18px]" /></span>
                    <button onClick={() => open(n)} className="min-w-0 flex-1 text-left">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={cx('text-sm text-ink', !n.read ? 'font-semibold' : 'font-medium')}>{n.title}</span>
                        {!n.read && <span className="size-2 rounded-full bg-warm" aria-label="Unread" />}
                      </span>
                      <span className="mt-0.5 block text-sm text-muted">{n.message}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                        <span>{TYPE_LABEL[n.type] || n.type}</span>
                        <span title={new Date(n.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}>{relativeTime(n.createdAt)}</span>
                        {n.link && <span className="inline-flex items-center gap-0.5 font-medium text-brand">Open<ArrowRight className="size-3" /></span>}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-start gap-1">
                      {!n.read && <IconButton size="sm" icon={Check} label="Mark as read" onClick={() => markRead(n)} />}
                      <IconButton size="sm" icon={Trash2} label="Delete notification" onClick={() => remove(n)} className="hover:text-critical" />
                    </div>
                  </motion.li>
                )
              })}
            </AnimatePresence>
          </ul>
        )}
      </Card>
      <Pagination page={page} pages={pages} onChange={setPage} className="mt-5" />
    </div>
  )
}
