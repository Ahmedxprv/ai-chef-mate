import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import {
  UserRound, SlidersHorizontal, Bell, Palette, PlugZap, Save, Lock, LogOut, Sun, Moon, Monitor, CircleCheck, CircleAlert, Wallet, RefreshCw,
} from 'lucide-react'
import { Button, Card, CardHeader, Input, PageHeader, Tabs, Badge, Spinner, ErrorState, useConfirm, cx } from '../../components/ui'
import { PASSWORD_RULES, PasswordStrength } from '../../components/settings/password'
import {
  DietPicker, RestrictionFields, CuisinePicker, CookingFields, BudgetFields, NutritionFields, AlertFields, pickEditable, validatePrefs, useCuisines,
} from '../../components/settings/PreferenceFields'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { useApi } from '../../hooks/useApi'
import { apiError, get, patch, post, tokenStore } from '../../services/api'

const TABS = [
  { value: 'profile', label: 'Profile', icon: UserRound },
  { value: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  { value: 'notifications', label: 'Notifications', icon: Bell },
  { value: 'appearance', label: 'Appearance', icon: Palette },
  { value: 'integrations', label: 'AI & integrations', icon: PlugZap },
]

function ProfileTab() {
  const { user, setUser, logout } = useAuth()
  const confirm = useConfirm()
  const [profile, setProfile] = useState({ name: user?.name || '', avatarUrl: user?.avatarUrl || '' })
  const [pErr, setPErr] = useState({})
  const [savingP, setSavingP] = useState(false)
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' })
  const [pwErr, setPwErr] = useState({})
  const [savingPw, setSavingPw] = useState(false)

  const saveProfile = async (e) => {
    e.preventDefault()
    const errs = {}
    if (profile.name.trim().length < 2) errs.name = 'Name is too short'
    if (profile.avatarUrl && !/^https?:\/\/\S+$/.test(profile.avatarUrl.trim())) errs.avatarUrl = 'Enter a full image URL (https://...)'
    setPErr(errs)
    if (Object.keys(errs).length) return
    setSavingP(true)
    try {
      const { data, message } = await patch('/auth/profile', { name: profile.name.trim(), avatarUrl: profile.avatarUrl.trim() })
      setUser(data)
      toast.success(message || 'Profile updated')
    } catch (err) { toast.error(apiError(err).message) } finally { setSavingP(false) }
  }

  const changePassword = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!pw.currentPassword) errs.currentPassword = 'Enter your current password'
    if (!PASSWORD_RULES.every((r) => r.test(pw.newPassword))) errs.newPassword = 'Password does not meet the requirements'
    if (pw.confirm !== pw.newPassword) errs.confirm = 'Passwords do not match'
    setPwErr(errs)
    if (Object.keys(errs).length) return
    setSavingPw(true)
    try {
      const { data, message } = await post('/auth/change-password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword })
      if (data?.token) tokenStore.set(data.token) // other sessions are signed out; keep this one
      setPw({ currentPassword: '', newPassword: '', confirm: '' })
      toast.success(message || 'Password changed')
    } catch (err) {
      const info = apiError(err)
      if (info.status === 400 && /current password/i.test(info.message)) setPwErr({ currentPassword: info.message })
      else toast.error(info.message)
    } finally { setSavingPw(false) }
  }

  const logoutAll = async () => {
    if (!(await confirm({ title: 'Log out of all devices?', message: 'Every session, including this one, will be signed out. You will need to log in again.', danger: true, confirmText: 'Log out everywhere' }))) return
    try {
      await post('/auth/logout-all')
      toast.success('Signed out of all sessions')
      logout()
    } catch (err) { toast.error(apiError(err).message) }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card className="p-6">
        <CardHeader title="Profile" subtitle="How you appear in the app" icon={UserRound} />
        <form onSubmit={saveProfile} className="space-y-4">
          <div className="flex items-center gap-4">
            {profile.avatarUrl && !pErr.avatarUrl ? <img src={profile.avatarUrl} alt="" className="size-16 rounded-2xl object-cover" onError={(e) => { e.currentTarget.style.display = 'none' }} />
              : <span className="grid size-16 place-items-center rounded-2xl bg-forest-700 text-lg font-semibold text-cream-100">{(profile.name || '?').slice(0, 1).toUpperCase()}</span>}
            <div className="min-w-0 text-sm"><p className="font-medium text-ink">{user?.email}</p><p className="text-muted">Email cannot be changed</p></div>
          </div>
          <Input label="Name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} error={pErr.name} />
          <Input label="Avatar image URL (optional)" placeholder="https://..." value={profile.avatarUrl} onChange={(e) => setProfile({ ...profile, avatarUrl: e.target.value })} error={pErr.avatarUrl} />
          <Button type="submit" icon={Save} loading={savingP}>Save profile</Button>
        </form>
      </Card>
      <div className="space-y-6">
        <Card className="p-6">
          <CardHeader title="Change password" subtitle="Other devices will be signed out" icon={Lock} />
          <form onSubmit={changePassword} className="space-y-4">
            <Input label="Current password" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} error={pwErr.currentPassword} />
            <div className="space-y-2">
              <Input label="New password" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} error={pwErr.newPassword} />
              <PasswordStrength password={pw.newPassword} />
            </div>
            <Input label="Confirm new password" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} error={pwErr.confirm} />
            <Button type="submit" variant="secondary" loading={savingPw}>Update password</Button>
          </form>
        </Card>
        <Card className="p-6">
          <CardHeader title="Sessions" subtitle="Signed in on a shared or lost device?" icon={LogOut} />
          <Button variant="danger-soft" icon={LogOut} onClick={logoutAll}>Log out of all devices</Button>
        </Card>
      </div>
    </div>
  )
}

function PreferenceTab({ sections }) {
  const { preferences, savePreferences } = useAuth()
  const cuisines = useCuisines()
  const [value, setValue] = useState(() => pickEditable(preferences || {}))
  const [errors, setErrors] = useState({})
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const onChange = (p) => { setValue((v) => ({ ...v, ...p })); setDirty(true); setErrors({}) }

  const save = async () => {
    const errs = validatePrefs(value)
    if (Object.keys(errs).length) { setErrors(errs); toast.error('Please fix the highlighted values'); return }
    setSaving(true)
    try {
      await savePreferences(value)
      setDirty(false)
      toast.success('Preferences saved')
    } catch (err) { toast.error(apiError(err).message) } finally { setSaving(false) }
  }

  const all = {
    diet: { title: 'Diet', sub: 'Recipes outside your diet are never recommended', el: <DietPicker value={value.dietType} onChange={(dietType) => onChange({ dietType })} /> },
    restrictions: { title: 'Allergies & dislikes', el: <RestrictionFields value={value} onChange={onChange} /> },
    cuisines: { title: 'Favourite cuisines', el: <CuisinePicker value={value.favouriteCuisines} onChange={(favouriteCuisines) => onChange({ favouriteCuisines })} cuisines={cuisines} /> },
    cooking: { title: 'Cooking', el: <CookingFields value={value} onChange={onChange} errors={errors} /> },
    budget: { title: 'Budget & currency', sub: 'Estimated costs only, never live prices', el: <BudgetFields value={value} onChange={onChange} errors={errors} />, extra: <Link to="/app/settings/prices" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand hover:underline"><Wallet className="size-4" />Edit ingredient prices</Link> },
    nutrition: { title: 'Nutrition goal & targets', el: <NutritionFields value={value} onChange={onChange} errors={errors} /> },
    alerts: { title: 'Alerts', el: <AlertFields value={value} onChange={onChange} errors={errors} /> },
  }

  return (
    <div className="space-y-6 pb-20">
      {sections.map((k) => (
        <Card key={k} className="p-6">
          <CardHeader title={all[k].title} subtitle={all[k].sub} action={all[k].extra} />
          {all[k].el}
        </Card>
      ))}
      <div className={cx('sticky bottom-20 z-10 flex items-center justify-end gap-3 rounded-2xl border border-line bg-surface/95 p-3 shadow-[var(--shadow-lift)] backdrop-blur transition lg:bottom-4', !dirty && 'opacity-80')}>
        <span className="mr-auto pl-2 text-sm text-muted">{dirty ? 'You have unsaved changes' : 'All changes saved'}</span>
        {dirty && <Button variant="ghost" onClick={() => { setValue(pickEditable(preferences || {})); setDirty(false); setErrors({}) }}>Discard</Button>}
        <Button icon={Save} onClick={save} loading={saving} disabled={!dirty}>Save changes</Button>
      </div>
    </div>
  )
}

function AppearanceTab() {
  const { theme, setTheme } = useTheme()
  const opts = [{ value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }, { value: 'system', label: 'System', icon: Monitor }]
  return (
    <Card className="p-6">
      <CardHeader title="Theme" subtitle="Saved on this device" icon={Palette} />
      <div className="grid gap-3 sm:grid-cols-3">
        {opts.map((o) => (
          <button key={o.value} onClick={() => setTheme(o.value)} aria-pressed={theme === o.value}
            className={cx('flex items-center gap-3 rounded-2xl border p-4 text-left transition', theme === o.value ? 'border-brand bg-brand-soft ring-4 ring-brand/10' : 'border-line hover:border-line-strong')}>
            <o.icon className="size-5 text-brand" /><span className="font-medium text-ink">{o.label}</span>
          </button>
        ))}
      </div>
    </Card>
  )
}

function StatusRow({ label, ok, detail, hint }) {
  return (
    <div className="flex items-start gap-3 py-3.5">
      {ok ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-good" /> : <CircleAlert className="mt-0.5 size-5 shrink-0 text-warning" />}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><p className="font-medium text-ink">{label}</p><Badge tone={ok ? 'good' : 'warning'}>{ok ? 'Configured' : 'Fallback'}</Badge></div>
        <p className="mt-0.5 text-sm text-muted">{detail}</p>
        {!ok && hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      </div>
    </div>
  )
}

function IntegrationsTab() {
  const { data, loading, error, reload } = useApi(() => get('/health'), [])
  if (loading) return <div className="grid place-items-center py-16"><Spinner /></div>
  if (error) return <ErrorState error={error} onRetry={reload} />
  const c = data?.capabilities || {}
  return (
    <Card className="p-6">
      <CardHeader title="AI & integrations status" subtitle="Read-only. Configured by the server administrator in server/.env" icon={PlugZap}
        action={<Button variant="ghost" size="sm" icon={RefreshCw} onClick={() => reload()}>Refresh</Button>} />
      <div className="divide-y divide-line">
        <StatusRow label="Database" ok={data?.database === 'connected'} detail={data?.database === 'connected' ? 'Connected' : 'Not connected'} />
        <StatusRow label="AI assistant & recipe generation" ok={!!c.ai?.configured} detail={c.ai?.configured ? `Provider: ${c.ai.provider}${c.ai.model ? ` · Model: ${c.ai.model}` : ''}` : 'Not configured. Rule-based recommendations, planning and manual recipes still work.'} hint="Set GEMINI_API_KEY (free) or ANTHROPIC_API_KEY on the server (see README)." />
        <StatusRow label="Ingredient photo recognition" ok={!!c.vision?.configured} detail={c.vision?.configured ? `Provider: ${c.vision.provider}. ${c.vision.confidenceNote || ''}` : 'Not configured. Add ingredients manually instead.'} hint="Uses the same AI provider configuration as the assistant." />
        <StatusRow label="Image storage" ok={c.imageStorage === 'cloudinary'} detail={c.imageStorage === 'cloudinary' ? 'Cloudinary' : 'Local server storage (/uploads). Fine for development.'} hint="Set CLOUDINARY_* variables for cloud storage." />
        <StatusRow label="Email delivery" ok={c.email === 'smtp'} detail={c.email === 'smtp' ? 'SMTP' : 'Development console. Password reset links are printed in the server log.'} hint="Set SMTP_* variables to send real emails." />
      </div>
      <p className="mt-4 text-xs text-muted">API keys are never sent to the browser. This panel only shows whether each service is configured.</p>
    </Card>
  )
}

export default function Settings() {
  const [tab, setTab] = useState('profile')
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Settings" description="Manage your profile, food preferences, alerts and appearance." />
      <Tabs tabs={TABS} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'profile' && <ProfileTab />}
      {tab === 'preferences' && <PreferenceTab key="prefs" sections={['diet', 'restrictions', 'cuisines', 'cooking', 'budget', 'nutrition']} />}
      {tab === 'notifications' && <PreferenceTab key="alerts" sections={['alerts']} />}
      {tab === 'appearance' && <AppearanceTab />}
      {tab === 'integrations' && <IntegrationsTab />}
    </div>
  )
}
