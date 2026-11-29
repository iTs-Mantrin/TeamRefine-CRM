import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { AuthShell } from '@/pages/auth/AuthShell'
import { api, getErrorMessage } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const schema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  password: z.string().min(8, 'Use at least 8 characters'),
  confirm: z.string().min(1, 'Confirm your password'),
}).refine((values) => values.password === values.confirm, {
  message: 'Passwords do not match',
  path: ['confirm'],
})
type FormValues = z.infer<typeof schema>

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [serverError, setServerError] = useState('')

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { token: params.get('token') ?? '', password: '', confirm: '' },
  })

  useEffect(() => {
    const token = params.get('token')
    if (token) form.setValue('token', token)
  }, [params, form])

  const onSubmit = async (values: FormValues) => {
    setServerError('')
    try {
      await api.post('/auth/reset-password', { token: values.token, password: values.password }, { skipAuthRedirect: true })
      toast.success('Password updated. Please sign in.')
      navigate('/login', { replace: true })
    } catch (error) {
      const message = getErrorMessage(error)
      setServerError(message)
      toast.error(message)
    }
  }

  return (
    <AuthShell title="Choose a new password." subtitle="Use a strong, unique password to protect your workspace.">
      <div className="rounded-2xl border bg-card p-7 shadow-card">
        <div className="mb-6">
          <h2 className="text-xl font-semibold tracking-tight">Reset password</h2>
          <p className="mt-1 text-sm text-muted-foreground">Enter your reset token and new password.</p>
        </div>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError && <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{serverError}</div>}
          <div className="space-y-1.5">
            <Label htmlFor="token">Reset token</Label>
            <Input id="token" {...form.register('token')} placeholder="Paste the token from your email" />
            {form.formState.errors.token && <p className="text-[11px] text-destructive">{form.formState.errors.token.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">New password</Label>
            <Input id="password" type="password" {...form.register('password')} />
            {form.formState.errors.password && <p className="text-[11px] text-destructive">{form.formState.errors.password.message}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="confirm">Confirm password</Label>
            <Input id="confirm" type="password" {...form.register('confirm')} />
            {form.formState.errors.confirm && <p className="text-[11px] text-destructive">{form.formState.errors.confirm.message}</p>}
          </div>
          <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            Update password
          </Button>
        </form>
        <Link to="/login" className="mt-5 block text-center text-xs font-medium text-muted-foreground hover:text-foreground">
          Back to sign in
        </Link>
      </div>
    </AuthShell>
  )
}
