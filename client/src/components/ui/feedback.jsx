import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, RefreshCw, Sparkles, X, KeyRound } from 'lucide-react'
import { Button, cx } from './primitives'

export function EmptyState({ icon: Icon, title, description, action, image, className, compact }) {
  return (
    <div className={cx('flex flex-col items-center justify-center text-center', compact ? 'py-8 px-4' : 'py-14 px-6', className)}>
      {image ? <img src={image} alt="" className="mb-5 h-32 w-32 rounded-full object-cover opacity-90" /> : Icon && (
        <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand"><Icon className="size-7" /></div>
      )}
      <h3 className="font-display text-xl text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry, className, title = "We couldn't load this" }) {
  return (
    <div className={cx('flex flex-col items-center justify-center py-12 text-center', className)}>
      <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-critical-soft text-critical"><AlertTriangle className="size-6" /></div>
      <h3 className="font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{error?.message || 'Something went wrong.'}</p>
      {onRetry && <Button variant="secondary" size="sm" icon={RefreshCw} className="mt-4" onClick={() => onRetry()}>Try again</Button>}
    </div>
  )
}

/** Shown when an AI-powered feature is not configured on the server. Always offers a manual path. */
export function AiUnavailable({ title = 'AI is not configured', message, children, className }) {
  return (
    <div className={cx('rounded-2xl border border-dashed border-warning/40 bg-warning-soft/60 p-5', className)}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><KeyRound className="size-[18px]" /></span>
        <div className="min-w-0">
          <p className="font-semibold text-ink">{title}</p>
          <p className="mt-0.5 text-sm text-ink-2">{message || 'This feature needs an AI provider. Ask the administrator to add an AI key to the server configuration - GEMINI_API_KEY (free tier) or ANTHROPIC_API_KEY (see README).'}</p>
          {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
        </div>
      </div>
    </div>
  )
}

export function AiBadge({ className, children = 'AI' }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-forest-600 to-forest-500 px-2 py-0.5 text-[11px] font-semibold text-white', className)}><Sparkles className="size-3" />{children}</span>
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md', className }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e) => e.key === 'Escape' && onClose?.()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    setTimeout(() => ref.current?.querySelector('input,select,textarea,button:not([data-close])')?.focus(), 50)
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev }
  }, [open, onClose])
  const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <motion.div className="absolute inset-0 bg-forest-950/40 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={title}
            initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16, scale: 0.98 }} transition={{ type: 'spring', damping: 28, stiffness: 340 }}
            className={cx('relative w-full max-h-[92vh] overflow-y-auto scrollbar-thin rounded-t-3xl sm:rounded-3xl bg-surface border border-line shadow-[var(--shadow-lift)]', widths[size], className)}>
            {(title || onClose) && (
              <div className="sticky top-0 z-10 flex items-start justify-between gap-4 bg-surface/95 backdrop-blur px-6 pt-5 pb-3">
                <div>
                  {title && <h2 className="font-display text-xl text-ink">{title}</h2>}
                  {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
                </div>
                {onClose && <button data-close aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-muted hover:bg-surface-2 hover:text-ink"><X className="size-5" /></button>}
              </div>
            )}
            <div className="px-6 pb-6">{children}</div>
            {footer && <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-line bg-surface/95 backdrop-blur px-6 py-4">{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

/* ---------------- Confirmation dialog (promise based) ---------------- */
const ConfirmContext = createContext(null)

export function ConfirmProvider({ children }) {
  const [state, setState] = useState(null)
  const confirm = useCallback((opts) => new Promise((resolve) => setState({ ...opts, resolve })), [])
  const close = (v) => { state?.resolve(v); setState(null) }
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title || 'Are you sure?'} size="sm"
        footer={<>
          <Button variant="secondary" onClick={() => close(false)}>{state?.cancelText || 'Cancel'}</Button>
          <Button variant={state?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>{state?.confirmText || 'Confirm'}</Button>
        </>}>
        <p className="text-sm text-ink-2">{state?.message}</p>
      </Modal>
    </ConfirmContext.Provider>
  )
}

/** const confirm = useConfirm(); if (await confirm({ title, message, danger: true })) ... */
export const useConfirm = () => useContext(ConfirmContext)
