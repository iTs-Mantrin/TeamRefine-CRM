import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, Loader2, LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { AuthShell } from '@/pages/auth/AuthShell'
import { useAuth } from '@/context/AuthContext'
import { getErrorMessage } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const schema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
})
type FormValues = z.infer<typeof schema>

const mfaSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code'),
})
type MfaFormValues = z.infer<typeof mfaSchema>

export function LoginPage() {
  const { login, verifyMfa } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [showPassword, setShowPassword] = useState(false)
  const [serverError, setServerError] = useState('')
  const [mfaToken, setMfaToken] = useState('')

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  })
  const mfaForm = useForm<MfaFormValues>({
    resolver: zodResolver(mfaSchema),
    defaultValues: { code: '' },
  })

  const finishLogin = () => {
    toast.success('Welcome back')
    const from = (location.state as { from?: string } | null)?.from
    navigate(from && from.startsWith('/app') ? from : '/app', { replace: true })
  }

  const onSubmit = async (values: FormValues) => {
    setServerError('')
    try {
      const result = await login(values.email.trim(), values.password)
      if (result.mfaRequired) {
        setMfaToken(result.mfaToken ?? '')
        setServerError('')
        return
      }
      finishLogin()
    } catch (error) {
      const message = getErrorMessage(error)
      setServerError(message)
      toast.error(message)
    }
  }

  const onMfaSubmit = async (values: MfaFormValues) => {
    setServerError('')
    try {
      await verifyMfa(mfaToken, values.code)
      finishLogin()
    } catch (error) {
      const message = getErrorMessage(error)
      setServerError(message)
      toast.error(message)
    }
  }

  const onBack = () => {
    setMfaToken('')
    mfaForm.reset()
    setServerError('')
  }

  return (
    <AuthShell
      title="Run your client work with clarity."
      subtitle="Track every lead, project, milestone and payment from a single, beautifully focused workspace."
    >
      <div className="rounded-2xl border bg-card p-7 shadow-card">
        {serverError && (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
            {serverError}
          </div>
        )}
        {mfaToken ? (
          <>
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-tight">Verify your identity</h2>
              <p className="mt-1 text-sm text-muted-foreground">Enter the 6-digit code from your authenticator app.</p>
            </div>
            <form onSubmit={mfaForm.handleSubmit(onMfaSubmit)} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="code">Verification code</Label>
                <div className="relative">
                  <ShieldCheck className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    className="pl-9 tracking-[0.3em]"
                    {...mfaForm.register('code')}
                  />
                </div>
                {mfaForm.formState.errors.code && <p className="text-[11px] text-destructive">{mfaForm.formState.errors.code.message}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={mfaForm.formState.isSubmitting}>
                {mfaForm.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Verify and sign in
              </Button>
              <Button type="button" variant="ghost" className="w-full" onClick={onBack}>
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back to sign in
              </Button>
            </form>
          </>
        ) : (
          <>
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-tight">Sign in to your account</h2>
              <p className="mt-1 text-sm text-muted-foreground">Enter your credentials to continue.</p>
            </div>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input id="email" type="email" autoComplete="email" placeholder="you@company.com" className="pl-9" {...form.register('email')} />
                </div>
                {form.formState.errors.email && <p className="text-[11px] text-destructive">{form.formState.errors.email.message}</p>}
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link to="/forgot-password" className="text-[11px] font-medium text-primary hover:underline">Forgot password?</Link>
                </div>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="px-9"
                    {...form.register('password')}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {form.formState.errors.password && <p className="text-[11px] text-destructive">{form.formState.errors.password.message}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Sign in
              </Button>
            </form>
          </>
        )}
        <div className="mt-6 rounded-lg border border-dashed bg-muted/40 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
          <span className="font-semibold text-foreground">Demo hint:</span> use the credentials provisioned by your administrator.
          Client portal users should open the dedicated portal link instead.
        </div>
      </div>
    </AuthShell>
  )
}
