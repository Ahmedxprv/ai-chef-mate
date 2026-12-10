import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { Mail, ArrowLeft, MailCheck, Wrench, ExternalLink, Copy } from 'lucide-react'
import { Button, Input } from '../../components/ui'
import { apiError, post } from '../../services/api'

export default function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)

  const submit = async (e) => {
    e.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email')
    setLoading(true)
    try {
      const res = await post('/auth/forgot-password', { email: email.trim() })
      setResult({ ...res.data, message: res.message })
    } catch (err) {
      setError(apiError(err).message)
    } finally {
      setLoading(false)
    }
  }

  const devLink = result?.devResetLink
  const localPath = devLink ? (() => { try { const u = new URL(devLink); return u.pathname + u.search } catch { return null } })() : null

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <Link to="/login" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="size-4" />Back to login</Link>
      {!result ? (
        <>
          <h1 className="font-display text-3xl text-ink">Reset your password</h1>
          <p className="mt-1.5 text-sm text-muted">Enter the email you signed up with and we'll send you a link to choose a new password.</p>
          <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
            <Input label="Email" type="email" autoComplete="email" icon={Mail} placeholder="you@example.com" value={email} onChange={(e) => { setEmail(e.target.value); setError('') }} error={error} />
            <Button type="submit" size="lg" className="w-full" loading={loading}>Send reset link</Button>
          </form>
        </>
      ) : (
        <div>
          <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand"><MailCheck className="size-6" /></span>
          <h1 className="mt-4 font-display text-3xl text-ink">Check your inbox</h1>
          <p className="mt-1.5 text-sm text-muted">{result.message || 'If an account exists for that email, a reset link has been sent.'} The link expires in 30 minutes.</p>

          {result.emailDelivery === 'dev-console' && (
            <div className="mt-6 rounded-2xl border border-dashed border-warning/50 bg-warning-soft/60 p-4">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><Wrench className="size-[18px]" /></span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-ink">Development mode: email not configured</p>
                  <p className="mt-0.5 text-xs text-ink-2">No SMTP server is set up, so no email was sent. The reset link was printed in the server console{devLink ? ' and is shown below for convenience. It is never shown in production.' : '. If no account exists for that email, no link was created.'}</p>
                  {devLink && (
                    <div className="mt-3 space-y-2">
                      <code className="block break-all rounded-lg bg-surface px-2.5 py-2 text-[11px] text-ink-2">{devLink}</code>
                      <div className="flex flex-wrap gap-2">
                        {localPath && <Link to={localPath} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-xs font-medium text-brand-ink hover:bg-brand-hover"><ExternalLink className="size-3.5" />Open reset page</Link>}
                        <Button size="xs" variant="secondary" icon={Copy} onClick={() => navigator.clipboard?.writeText(devLink).then(() => toast.success('Link copied'), () => toast.error('Could not copy'))}>Copy link</Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          <Button variant="ghost" className="mt-6" onClick={() => { setResult(null); setEmail('') }}>Use a different email</Button>
        </div>
      )}
    </motion.div>
  )
}
