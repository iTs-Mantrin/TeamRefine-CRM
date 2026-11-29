import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowLeft, CheckCircle2, Loader2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { AuthShell } from '@/pages/auth/AuthShell'
import { api, getErrorMessage } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const schema = z.object({ email: z.string().trim().email('Enter a valid email address') })
type FormValues = z.infer<typeof schema>

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: '' } })

  const onSubmit = async (values: FormValues) => {
    try {
      await api.post('/auth/forgot-password', { email: values.email.trim() }, { skipAuthRedirect: true })
      setSent(true)
      toast.success('Reset instructions sent')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <AuthShell title="Reset your access." subtitle="We'll send a secure reset link to your registered email address.">
      <div className="rounded-2xl border bg-card p-7 shadow-card">
        {sent ? (
          <div className="space-y-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Check your inbox</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                If an account exists for {form.getValues('email')}, a reset link is on its way.
              </p>
            </div>
            <Button asChild variant="outline" className="w-full">
              <Link to="/login"><ArrowLeft className="h-4 w-4" /> Back to sign in</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <h2 className="text-xl font-semibold tracking-tight">Forgot password?</h2>
              <p className="mt-1 text-sm text-muted-foreground">Enter your email to receive a reset link.</p>
            </div>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <Label htmlFor="email">Email address</Label>
                <Input id="email" type="email" placeholder="you@company.com" {...form.register('email')} />
                {form.formState.errors.email && <p className="text-[11px] text-destructive">{form.formState.errors.email.message}</p>}
              </div>
              <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Send reset link
              </Button>
            </form>
            <Link to="/login" className="mt-5 flex items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to sign in
            </Link>
          </>
        )}
      </div>
    </AuthShell>
  )
}
