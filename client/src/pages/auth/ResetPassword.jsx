import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { Lock, ArrowLeft, LinkIcon } from 'lucide-react'
import { Button, EmptyState, Input } from '../../components/ui'
import { PASSWORD_RULES, PasswordStrength } from '../../components/settings/password'
import { useAuth } from '../../context/AuthContext'
import { apiError, post } from '../../services/api'

export default function ResetPassword() {
  const [params] = useSearchParams()
  const token = params.get('token') || ''
  const { applySession } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ password: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [loading, setLoading] = useState(false)

  if (token.length < 20) {
    return (
      <EmptyState icon={LinkIcon} title="Invalid reset link" description="This password reset link is missing or incomplete. Request a new one to continue."
        action={<Link to="/forgot-password" className="inline-flex h-10 items-center rounded-xl bg-brand px-4 text-sm font-medium text-brand-ink hover:bg-brand-hover">Request a new link</Link>} />
    )
  }

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); setFormError('') }

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!PASSWORD_RULES.every((r) => r.test(form.password))) errs.password = 'Password does not meet the requirements'
    if (form.confirm !== form.password) errs.confirm = 'Passwords do not match'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setLoading(true)
    try {
      const { data, message } = await post('/auth/reset-password', { token, password: form.password })
      if (data?.token) {
        applySession(data)
        toast.success(message || 'Password reset. You are now signed in.')
        navigate('/app', { replace: true })
      } else {
        toast.success('Password reset. Please log in.')
        navigate('/login', { replace: true })
      }
    } catch (err) {
      setFormError(apiError(err).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <Link to="/login" className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-ink"><ArrowLeft className="size-4" />Back to login</Link>
      <h1 className="font-display text-3xl text-ink">Choose a new password</h1>
      <p className="mt-1.5 text-sm text-muted">Your new password will sign you out of other devices.</p>
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        {formError && (
          <div role="alert" className="rounded-xl border border-critical/30 bg-critical-soft px-3.5 py-2.5 text-sm text-critical">
            {formError} <Link to="/forgot-password" className="font-medium underline">Request a new link</Link>
          </div>
        )}
        <div className="space-y-2">
          <Input label="New password" type="password" autoComplete="new-password" icon={Lock} value={form.password} onChange={set('password')} error={errors.password} />
          <PasswordStrength password={form.password} />
        </div>
        <Input label="Confirm new password" type="password" autoComplete="new-password" icon={Lock} value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
        <Button type="submit" size="lg" className="w-full" loading={loading}>Reset password</Button>
      </form>
    </motion.div>
  )
}
