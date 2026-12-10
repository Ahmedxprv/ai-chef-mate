import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { Mail, Lock, Eye, EyeOff, FlaskConical, ArrowRight } from 'lucide-react'
import { Button, Input } from '../../components/ui'
import { useAuth } from '../../context/AuthContext'
import { apiError } from '../../services/api'

const DEMO = { email: 'demo@aichefmate.app', password: 'DemoChef123' }

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ email: '', password: '' })
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [formError, setFormError] = useState('')

  const set = (k) => (e) => { setForm((f) => ({ ...f, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); setFormError('') }

  const submit = async (e, creds = form) => {
    e?.preventDefault()
    const errs = {}
    if (!/^\S+@\S+\.\S+$/.test(creds.email.trim())) errs.email = 'Enter a valid email'
    if (!creds.password) errs.password = 'Enter your password'
    setErrors(errs)
    if (Object.keys(errs).length) return
    setLoading(true)
    try {
      const data = await login(creds.email.trim(), creds.password)
      toast.success(`Welcome back, ${data.user.name.split(' ')[0]}!`)
      const from = location.state?.from
      navigate(from || (data.preferences?.onboardingCompleted ? '/app' : '/app/welcome'), { replace: true })
    } catch (err) {
      const info = apiError(err)
      setFormError(info.status === 401 ? 'Incorrect email or password.' : info.message)
    } finally {
      setLoading(false)
    }
  }

  const useDemo = () => {
    setForm(DEMO)
    setErrors({})
    submit(null, DEMO)
  }

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <h1 className="font-display text-3xl text-ink">Welcome back</h1>
      <p className="mt-1.5 text-sm text-muted">Log in to see what's in your kitchen and what to cook next.</p>

      <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
        {formError && <div role="alert" className="rounded-xl border border-critical/30 bg-critical-soft px-3.5 py-2.5 text-sm text-critical">{formError}</div>}
        <Input label="Email" type="email" autoComplete="email" icon={Mail} placeholder="you@example.com" value={form.email} onChange={set('email')} error={errors.email} />
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="login-password" className="text-sm font-medium text-ink-2">Password</label>
            <Link to="/forgot-password" className="text-xs font-medium text-brand hover:underline">Forgot password?</Link>
          </div>
          <div className="relative">
            <Input id="login-password" type={show ? 'text' : 'password'} autoComplete="current-password" icon={Lock} placeholder="Your password" value={form.password} onChange={set('password')} className="pr-10" aria-invalid={!!errors.password} />
            <button type="button" onClick={() => setShow(!show)} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
              {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {errors.password && <p className="text-xs text-critical">{errors.password}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={loading} iconRight={ArrowRight}>Log in</Button>
      </form>

      <div className="mt-6 rounded-2xl border border-dashed border-line-strong bg-surface p-4">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-warm-soft text-warm"><FlaskConical className="size-[18px]" /></span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Exploring the project?</p>
            <p className="mt-0.5 text-xs text-muted">A demo account with sample data is available if the server was seeded with <code className="rounded bg-surface-2 px-1 py-0.5 text-[11px]">npm run seed:demo</code>. All of its data is labelled as demo data.</p>
            <Button variant="secondary" size="sm" className="mt-3" onClick={useDemo} disabled={loading}>Try the demo account</Button>
          </div>
        </div>
      </div>

      <p className="mt-8 text-center text-sm text-muted">New to AI Chef Mate? <Link to="/register" className="font-medium text-brand hover:underline">Create an account</Link></p>
    </motion.div>
  )
}
