import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { Mail, Lock, UserRound, ArrowRight } from 'lucide-react'
import { Button, Input } from '../../components/ui'
import { PASSWORD_RULES, PasswordStrength } from '../../components/settings/password'
import { useAuth } from '../../context/AuthContext'
import { apiError } from '../../services/api'

export default function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState('')
  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); setFormError('') }

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (form.name.trim().length < 2) errs.name = 'Enter your name'
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) errs.email = 'Enter a valid email'
    if (!PASSWORD_RULES.every((r) => r.test(form.password))) errs.password = 'Password does not meet the requirements'
    if (form.confirm !== form.password) errs.confirm = 'Passwords do not match'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setLoading(true)
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password })
      toast.success('Account created. Let us set up your kitchen!')
      navigate('/app/welcome', { replace: true })
    } catch (err) {
      const info = apiError(err)
      if (info.status === 409) setErrors({ email: 'An account with this email already exists' })
      else if (info.details?.length) {
        const fe = {}
        info.details.forEach((d) => { if (d.path) fe[d.path] = d.message })
        setErrors(fe)
        if (!Object.keys(fe).length) setFormError(info.message)
      } else setFormError(info.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <h1 className="font-display text-3xl text-ink">Create your account</h1>
      <p className="mt-1.5 text-sm text-muted">Free to use. Takes less than a minute.</p>
      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        {formError && <div role="alert" className="rounded-xl border border-critical/30 bg-critical-soft px-3.5 py-2.5 text-sm text-critical">{formError}</div>}
        <Input label="Full name" autoComplete="name" icon={UserRound} placeholder="Jane Doe" value={form.name} onChange={set('name')} error={errors.name} />
        <Input label="Email" type="email" autoComplete="email" icon={Mail} placeholder="you@example.com" value={form.email} onChange={set('email')} error={errors.email} />
        <div className="space-y-2">
          <Input label="Password" type="password" autoComplete="new-password" icon={Lock} placeholder="Create a password" value={form.password} onChange={set('password')} error={errors.password} />
          <PasswordStrength password={form.password} />
        </div>
        <Input label="Confirm password" type="password" autoComplete="new-password" icon={Lock} placeholder="Repeat your password" value={form.confirm} onChange={set('confirm')} error={errors.confirm} />
        <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={ArrowRight}>Create account</Button>
      </form>
      <p className="mt-8 text-center text-sm text-muted">Already have an account? <Link to="/login" className="font-medium text-brand hover:underline">Log in</Link></p>
    </motion.div>
  )
}
