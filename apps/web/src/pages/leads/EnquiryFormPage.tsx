import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ENQUIRY_TYPES, type EnquiryType } from '@/types'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  AlertCircle, CheckCircle2, Mail, Phone, Send, ShieldCheck,
} from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { EnquiryLanding } from './EnquiryLanding'

type OtpChannel = 'email' | 'phone'

interface EnquiryConfig {
  label?: string
  description?: string
  enquiryType?: EnquiryType
  companyName?: string
  enquiryTypes?: EnquiryType[]
  otpTtlMinutes?: number
  emailDelivery?: boolean
  whatsappDelivery?: boolean
}

interface OtpResult {
  channel: OtpChannel
  contact: string
  expiresAt?: string
  delivered?: boolean
}

interface VerifyResult {
  channel: OtpChannel
  verificationToken: string
  expiresAt?: string
}

interface SubmitResult {
  id: string
  leadId: string
}

// Temporarily disabled. Set to true to re-enable email + WhatsApp OTP verification.
const OTP_ENABLED: boolean = false

export function EnquiryFormPage() {
  const { token = '' } = useParams()
  const [formOpen, setFormOpen] = useState(false)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [company, setCompany] = useState('')
  const [enquiryType, setEnquiryType] = useState<string>(ENQUIRY_TYPES[0])
  const [serviceType, setServiceType] = useState('')
  const [preferredDate, setPreferredDate] = useState('')
  const [preferredTime, setPreferredTime] = useState('')
  const [message, setMessage] = useState('')
  const [budgetRange, setBudgetRange] = useState('')
  const [emailContact, setEmailContact] = useState('')
  const [phoneContact, setPhoneContact] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [phoneCode, setPhoneCode] = useState('')
  const [emailVerificationToken, setEmailVerificationToken] = useState('')
  const [phoneVerificationToken, setPhoneVerificationToken] = useState('')
  const [emailResendAt, setEmailResendAt] = useState(0)
  const [phoneResendAt, setPhoneResendAt] = useState(0)
  const [emailDeliveryMessage, setEmailDeliveryMessage] = useState('')
  const [phoneDeliveryMessage, setPhoneDeliveryMessage] = useState('')
  const [now, setNow] = useState(Date.now())
  const [submitted, setSubmitted] = useState<SubmitResult | null>(null)

  const emailResendIn = Math.max(0, Math.ceil((emailResendAt - now) / 1000))
  const phoneResendIn = Math.max(0, Math.ceil((phoneResendAt - now) / 1000))
  const hasResendCooldown = emailResendIn > 0 || phoneResendIn > 0

  useEffect(() => {
    if (!hasResendCooldown) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasResendCooldown])

  const configQuery = useQuery({
    queryKey: ['enquiry-config', token],
    queryFn: () => api.get<EnquiryConfig>(`/enquiry/${token}`, undefined, { skipAuthRedirect: true }),
    enabled: Boolean(token),
    retry: false,
  })

  useEffect(() => {
    const data = configQuery.data
    if (!data) return
    if (data.enquiryType && ENQUIRY_TYPES.includes(data.enquiryType)) {
      setEnquiryType(data.enquiryType)
      return
    }
    const allowed: EnquiryType[] = data.enquiryTypes?.length ? data.enquiryTypes : [...ENQUIRY_TYPES]
    setEnquiryType((current) => (allowed.includes(current as EnquiryType) ? current : allowed[0]))
  }, [configQuery.data])

  const sendOtp = useMutation({
    mutationFn: ({ channel, contact }: { channel: OtpChannel; contact: string }) =>
      api.post<OtpResult>(
        `/enquiry/${token}/otp/send`,
        channel === 'email' ? { channel, email: contact } : { channel, phone: contact },
        { skipAuthRedirect: true },
      ),
    onSuccess: (result) => {
      const deliveryMessage = `Code delivered by ${result.channel === 'email' ? 'email' : 'WhatsApp'}.`
      const resendAt = Date.now() + 60_000
      if (result.channel === 'email') {
        setEmailContact(result.contact)
        setEmailCode('')
        setEmailDeliveryMessage(deliveryMessage)
        setEmailResendAt(resendAt)
      } else {
        setPhoneContact(result.contact)
        setPhoneCode('')
        setPhoneDeliveryMessage(deliveryMessage)
        setPhoneResendAt(resendAt)
      }
      setNow(Date.now())
      toast.success(result.channel === 'email' ? 'Code sent to your email' : 'Code sent to your phone on WhatsApp')
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const verifyOtp = useMutation({
    mutationFn: ({ channel, contact, code }: { channel: OtpChannel; contact: string; code: string }) =>
      api.post<VerifyResult>(
        `/enquiry/${token}/otp/verify`,
        channel === 'email' ? { channel, email: contact, code } : { channel, phone: contact, code },
        { skipAuthRedirect: true },
      ),
    onSuccess: (result) => {
      if (result.channel === 'email') {
        setEmailVerificationToken(result.verificationToken)
        setEmailDeliveryMessage('')
      } else {
        setPhoneVerificationToken(result.verificationToken)
        setPhoneDeliveryMessage('')
      }
      toast.success(`${result.channel === 'email' ? 'Email' : 'Phone'} verified`)
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const submitEnquiry = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api.post<SubmitResult>(`/enquiry/${token}/submit`, payload, { skipAuthRedirect: true }),
    onSuccess: (result) => {
      setSubmitted(result)
      toast.success('Thank you. Your enquiry has been submitted.')
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const config = configQuery.data
  const emailSending = sendOtp.isPending && sendOtp.variables?.channel === 'email'
  const phoneSending = sendOtp.isPending && sendOtp.variables?.channel === 'phone'
  const emailVerifying = verifyOtp.isPending && verifyOtp.variables?.channel === 'email'
  const phoneVerifying = verifyOtp.isPending && verifyOtp.variables?.channel === 'phone'
  const enquiryTypes: EnquiryType[] = config?.enquiryTypes?.length ? config.enquiryTypes : [...ENQUIRY_TYPES]
  const verified = OTP_ENABLED ? Boolean(emailVerificationToken && phoneVerificationToken) : true
  const progress = submitted ? 100 : verified ? 75 : emailVerificationToken || phoneVerificationToken ? 50 : 25

  const openForm = (purpose?: string) => {
    if (purpose && !config?.enquiryType && enquiryTypes.includes(purpose as EnquiryType)) {
      setEnquiryType(purpose)
    }
    setFormOpen(true)
  }

  const submit = () => {
    submitEnquiry.mutate({
      fullName,
      email: emailContact || email,
      phone: phoneContact || phone,
      company: company || undefined,
      enquiryType,
      serviceType: serviceType || undefined,
      preferredDate: preferredDate || undefined,
      preferredTime: preferredTime || undefined,
      message: message || undefined,
      budgetRange: budgetRange || undefined,
      ...(OTP_ENABLED ? { emailVerificationToken, phoneVerificationToken } : {}),
    })
  }

  if (configQuery.isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-4">
        <div className="w-full max-w-xl space-y-5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-primary to-indigo-500 text-white">
              <Send className="h-5 w-5" />
            </span>
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
          <Card>
            <CardContent className="space-y-3 p-8">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-10 w-40" />
            </CardContent>
          </Card>
        </div>
      </main>
    )
  }

  if (configQuery.isError || !config) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-white to-blue-50 p-4 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900">
        <Card className="w-full max-w-xl border-dashed">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
              <AlertCircle className="h-7 w-7" />
            </div>
            <CardTitle className="text-xl">This enquiry link isn’t available</CardTitle>
            <CardDescription className="mx-auto max-w-sm">
              {getErrorMessage(configQuery.error)} If you believe this is a mistake, please contact the team that shared the link with you.
            </CardDescription>
          </CardHeader>
          <CardContent className="text-center">
            <p className="text-xs text-muted-foreground">TeamRefine Solutions</p>
          </CardContent>
        </Card>
      </main>
    )
  }

  return (
    <>
      <EnquiryLanding config={config} onStart={openForm} />

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-3xl overflow-y-auto p-0">
          <div className="space-y-5 p-6">
            <DialogHeader className="pr-8">
              <div className="flex items-center gap-2.5">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-primary text-primary-foreground">
                  <Send className="h-5 w-5" />
                </span>
                <div>
                  <DialogTitle>{config.enquiryType || config.label || 'Tell us about your requirement'}</DialogTitle>
                  <DialogDescription>
                    {config.description || 'We will review your enquiry and get back to you shortly.'}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

            <Progress value={progress} />

            {submitted ? (
              <div className="space-y-4 py-4 text-center">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold">Enquiry submitted</h2>
                  <p className="text-sm text-muted-foreground">Reference: {submitted.leadId}</p>
                </div>
                <p className="mx-auto max-w-md text-sm text-muted-foreground">
                  Thank you for contacting {config.companyName || 'TeamRefine Solutions'}. Our team has received your enquiry.
                </p>
                <Button onClick={() => setFormOpen(false)} className="mt-2">
                  Done
                </Button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="fullName">Full name</Label>
                    <Input id="fullName" value={fullName} onChange={(event) => setFullName(event.target.value)} placeholder="Your name" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="company">Company (optional)</Label>
                    <Input id="company" value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Company name" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email address</Label>
                    {OTP_ENABLED && config?.emailDelivery === false ? <p className="text-xs text-amber-600">Email delivery is not configured. Ask the link owner to configure Gmail or another mail provider.</p> : null}
                    <div className="flex gap-2">
                      <Input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={Boolean(emailContact)} placeholder="you@example.com" />
                      {OTP_ENABLED && (
                        <Button type="button" variant="outline" onClick={() => sendOtp.mutate({ channel: 'email', contact: email })} disabled={!email || Boolean(emailContact) || emailSending || config?.emailDelivery === false}><Mail className="mr-2 h-4 w-4" />{emailSending ? 'Sending...' : 'Verify'}</Button>
                      )}
                    </div>
                    {emailContact && !emailVerificationToken ? (
                      <div className="space-y-2 rounded-lg border border-emerald-500/60 bg-emerald-50 p-3 dark:bg-emerald-950/30">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Enter the code sent to {emailContact}</p>
                          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => sendOtp.mutate({ channel: 'email', contact: emailContact })} disabled={emailResendIn > 0 || emailSending}>
                            {emailResendIn > 0 ? `Resend in ${emailResendIn}s` : emailSending ? 'Sending...' : 'Resend code'}
                          </Button>
                        </div>
                        <p className="text-xs text-emerald-700 dark:text-emerald-300">{emailDeliveryMessage}</p>
                        <div className="flex gap-2">
                          <Input id="emailCode" inputMode="numeric" maxLength={6} value={emailCode} onChange={(event) => setEmailCode(event.target.value)} placeholder="6-digit code" className="border-emerald-500 focus-visible:ring-emerald-500" />
                          <Button type="button" onClick={() => verifyOtp.mutate({ channel: 'email', contact: emailContact, code: emailCode })} disabled={emailCode.length < 6 || emailVerifying}>{emailVerifying ? 'Confirming...' : 'Confirm'}</Button>
                        </div>
                      </div>
                    ) : emailVerificationToken ? (
                      <p className="flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" />Email verified</p>
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone number</Label>
                    {OTP_ENABLED && config?.whatsappDelivery === false ? <p className="text-xs text-amber-600">WhatsApp delivery is not configured. Ask the link owner to enable Meta Cloud API.</p> : null}
                    <div className="flex gap-2">
                      <Input id="phone" value={phone} onChange={(event) => setPhone(event.target.value)} disabled={Boolean(phoneContact)} placeholder="+91 98765 43210" />
                      {OTP_ENABLED && (
                        <Button type="button" variant="outline" onClick={() => sendOtp.mutate({ channel: 'phone', contact: phone })} disabled={!phone || Boolean(phoneContact) || phoneSending || config?.whatsappDelivery === false}><Phone className="mr-2 h-4 w-4" />{phoneSending ? 'Sending...' : 'Verify'}</Button>
                      )}
                    </div>
                    {phoneContact && !phoneVerificationToken ? (
                      <div className="space-y-2 rounded-lg border border-emerald-500/60 bg-emerald-50 p-3 dark:bg-emerald-950/30">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Enter the code sent on WhatsApp to {phoneContact}</p>
                          <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => sendOtp.mutate({ channel: 'phone', contact: phoneContact })} disabled={phoneResendIn > 0 || phoneSending}>
                            {phoneResendIn > 0 ? `Resend in ${phoneResendIn}s` : phoneSending ? 'Sending...' : 'Resend code'}
                          </Button>
                        </div>
                        <p className="text-xs text-emerald-700 dark:text-emerald-300">{phoneDeliveryMessage}</p>
                        <div className="flex gap-2">
                          <Input id="phoneCode" inputMode="numeric" maxLength={6} value={phoneCode} onChange={(event) => setPhoneCode(event.target.value)} placeholder="6-digit code" className="border-emerald-500 focus-visible:ring-emerald-500" />
                          <Button type="button" onClick={() => verifyOtp.mutate({ channel: 'phone', contact: phoneContact, code: phoneCode })} disabled={phoneCode.length < 6 || phoneVerifying}>{phoneVerifying ? 'Confirming...' : 'Confirm'}</Button>
                        </div>
                      </div>
                    ) : phoneVerificationToken ? (
                      <p className="flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" />Phone verified</p>
                    ) : null}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Enquiry type</Label>
                    {config.enquiryType ? (
                      <div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm">{config.enquiryType}</div>
                    ) : (
                      <Select value={enquiryType} onValueChange={setEnquiryType}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{enquiryTypes.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
                      </Select>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="serviceType">Service of interest (optional)</Label>
                    <Input id="serviceType" value={serviceType} onChange={(event) => setServiceType(event.target.value)} placeholder="e.g. Web development" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="preferredDate">Preferred date (optional)</Label>
                    <Input id="preferredDate" type="date" value={preferredDate} onChange={(event) => setPreferredDate(event.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="preferredTime">Preferred time (optional)</Label>
                    <Input id="preferredTime" type="time" value={preferredTime} onChange={(event) => setPreferredTime(event.target.value)} />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="budgetRange">Budget range (optional)</Label>
                    <Input id="budgetRange" value={budgetRange} onChange={(event) => setBudgetRange(event.target.value)} placeholder="e.g. ₹1,00,000 – ₹2,00,000" />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="message">Message (optional)</Label>
                    <Textarea id="message" value={message} onChange={(event) => setMessage(event.target.value)} rows={4} placeholder="Tell us a little more about your project" />
                  </div>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4" />{OTP_ENABLED ? 'Both email and phone are verified before submission.' : 'We will contact you to confirm your details.'}</p>
                  <Button onClick={submit} disabled={!verified || !fullName || !email || !phone || submitEnquiry.isPending} size="lg">
                    <Send className="mr-2 h-4 w-4" />{submitEnquiry.isPending ? 'Submitting...' : 'Submit enquiry'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
