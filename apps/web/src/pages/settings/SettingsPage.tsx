import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Building2, ClipboardList, Globe2, Mail, Save, SlidersHorizontal } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { useSettings } from '@/context/SettingsContext'
import type { DataRecord } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { NotificationPreferencesCard } from './NotificationPreferencesCard'
import { ProfileSettingsCard } from './ProfileSettingsCard'

const NOTIFICATION_FIELDS: { key: string; label: string }[] = [
  { key: 'newLead', label: 'New leads' },
  { key: 'followUpDue', label: 'Follow-ups due' },
  { key: 'followUpOverdue', label: 'Follow-ups overdue' },
  { key: 'projectDeadline', label: 'Project deadlines' },
  { key: 'taskOverdue', label: 'Overdue tasks' },
  { key: 'clientFeedback', label: 'Client feedback' },
  { key: 'clientMessage', label: 'Client messages' },
  { key: 'paymentDue', label: 'Payments due' },
  { key: 'invoiceDue', label: 'Invoices due' },
  { key: 'changeRequestCreated', label: 'Change requests' },
  { key: 'timeLogSubmitted', label: 'Time logs submitted' },
  { key: 'emailNotifications', label: 'Email admins for events' },
]

const PORTAL_BOOLEAN_FIELDS: { key: string; label: string }[] = [
  { key: 'allowMilestoneApproval', label: 'Allow milestone approval' },
  { key: 'allowFeedback', label: 'Allow feedback' },
  { key: 'allowMessages', label: 'Allow messages' },
  { key: 'allowDocumentDownload', label: 'Allow document downloads' },
]

const COMPANY_FIELDS: { key: string; label: string; type?: string }[] = [
  { key: 'companyName', label: 'Company name' },
  { key: 'email', label: 'Company email', type: 'email' },
  { key: 'phone', label: 'Phone' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'website', label: 'Website' },
  { key: 'currency', label: 'Currency' },
  { key: 'currencySymbol', label: 'Currency symbol' },
  { key: 'timezone', label: 'Timezone' },
  { key: 'address', label: 'Address' },
]

function asText(value: unknown): string {
  return value == null ? '' : String(value)
}

export function SettingsPage() {
  const { settings, isLoading } = useSettings()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<DataRecord>({})

  useEffect(() => {
    if (settings) setForm(JSON.parse(JSON.stringify(settings)) as DataRecord)
  }, [settings])

  const save = useMutation({
    mutationFn: () => api.put<DataRecord>('/settings', form),
    onSuccess: (data: DataRecord) => {
      setForm(data)
      toast.success('Settings saved')
      void queryClient.invalidateQueries({ queryKey: ['settings'] })
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const setValue = (key: string, value: unknown) => setForm((current) => ({ ...current, [key]: value }))
  const setNested = (group: string, key: string, value: unknown) =>
    setForm((current) => ({ ...current, [group]: { ...(current[group] ?? {}), [key]: value } }))

  if (isLoading) {
    return <div className="space-y-4"><Skeleton className="h-8 w-56" /><Skeleton className="h-96 w-full" /></div>
  }

  const prefixes = (form.idPrefixes ?? {}) as Record<string, string>
  const notifications = (form.notificationSettings ?? {}) as Record<string, boolean>
  const portal = (form.portalSettings ?? {}) as Record<string, unknown>
  const theme = (form.theme ?? {}) as Record<string, unknown>
  const prefixKeys = Object.keys(prefixes).sort()
  const missingNotificationKeys = Object.keys(notifications).filter((key) => !NOTIFICATION_FIELDS.some((field) => field.key === key))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage company details, record numbering, notifications and client portal defaults. Workspace plan, usage and security are configured on their own pages."
        actions={<Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}><Save className="h-4 w-4" /> Save changes</Button>}
      />

      <ProfileSettingsCard />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Building2 className="h-4 w-4" /> Company profile</CardTitle><CardDescription>Appears on quotations, receipts and the client portal.</CardDescription></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {COMPANY_FIELDS.map((field) => (
              <div key={field.key} className={field.key === 'address' ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
                <Label htmlFor={`company-${field.key}`}>{field.label}</Label>
                <Input id={`company-${field.key}`} type={field.type} value={asText(form[field.key])} onChange={(event) => setValue(field.key, event.target.value)} />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4" /> Preferences</CardTitle><CardDescription>Defaults used for new records and appearance.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>Theme mode</Label>
              <Select value={String(theme.mode ?? 'system')} onValueChange={(value) => setNested('theme', 'mode', value)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{['light', 'dark', 'system'].map((mode) => <SelectItem key={mode} value={mode} className="capitalize">{mode}</SelectItem>)}</SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">The saved mode is applied when the app loads.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="accent">Accent color</Label>
              <Input id="accent" value={String(theme.accent ?? '#2563eb')} onChange={(event) => setNested('theme', 'accent', event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Record ID prefixes</Label>
              {prefixKeys.map((key) => (
                <div key={key} className="flex items-center gap-2">
                  <span className="w-32 text-xs capitalize text-muted-foreground">{key.replace(/([A-Z])/g, ' $1')}</span>
                  <Input className="h-8" value={prefixes[key]} onChange={(event) => setNested('idPrefixes', key, event.target.value)} />
                </div>
              ))}
              {prefixKeys.length === 0 && <p className="text-xs text-muted-foreground">No prefixes configured by the backend.</p>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Mail className="h-4 w-4" /> Notifications</CardTitle><CardDescription>Choose which events notify your team and who receives event emails.</CardDescription></CardHeader>
          <CardContent className="space-y-1">
            <div className="space-y-1.5 pb-2">
              <Label htmlFor="notificationEmail">Notification email</Label>
              <Input id="notificationEmail" type="email" value={asText(form.notificationEmail)} onChange={(event) => setValue('notificationEmail', event.target.value)} />
              <p className="text-xs text-muted-foreground">Every notification is emailed to this address. SMTP delivery is configured through environment variables.</p>
            </div>
            {NOTIFICATION_FIELDS.map((field) => (
              <div key={field.key} className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-muted/50">
                <Label>{field.label}</Label>
                <Switch checked={Boolean(notifications[field.key])} onCheckedChange={(value) => setNested('notificationSettings', field.key, value)} />
              </div>
            ))}
            {missingNotificationKeys.map((key) => (
              <div key={key} className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-muted/50">
                <Label className="capitalize">{key.replace(/([A-Z])/g, ' $1')}</Label>
                <Switch checked={Boolean(notifications[key])} onCheckedChange={(value) => setNested('notificationSettings', key, value)} />
              </div>
            ))}
          </CardContent>
        </Card>

        <NotificationPreferencesCard />

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Globe2 className="h-4 w-4" /> Client portal</CardTitle><CardDescription>Control default portal behavior for new projects.</CardDescription></CardHeader>
          <CardContent className="space-y-1">
            {PORTAL_BOOLEAN_FIELDS.map((field) => (
              <div key={field.key} className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-muted/50">
                <Label>{field.label}</Label>
                <Switch checked={Boolean(portal[field.key])} onCheckedChange={(value) => setNested('portalSettings', field.key, value)} />
              </div>
            ))}
            <div className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-muted/50">
              <div className="space-y-0.5"><Label htmlFor="portal-expiry">Default link expiry (days)</Label><p className="text-xs text-muted-foreground">0 keeps new links active until revoked.</p></div>
              <Input id="portal-expiry" type="number" min={0} max={365} className="h-8 w-24" value={Number(portal.defaultExpiryDays ?? 0)} onChange={(event) => setNested('portalSettings', 'defaultExpiryDays', Number(event.target.value))} />
            </div>
            <div className="space-y-1.5 pt-3">
              <Label htmlFor="sheet-id">Google Spreadsheet ID</Label>
              <Input id="sheet-id" value={asText(form.googleSpreadsheetId)} onChange={(event) => setValue('googleSpreadsheetId', event.target.value)} placeholder="Leave blank to create automatically" />
              <p className="text-xs text-muted-foreground">Requires Google Sheets credentials to be configured. Current status: {form.googleSheetsConfigured ? 'configured' : 'not configured'}.</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><ClipboardList className="h-4 w-4" /> Integration status</CardTitle><CardDescription>Read-only status of settings that are managed elsewhere.</CardDescription></CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-lg border p-3"><p className="text-muted-foreground">Email delivery</p><p className="font-medium">{form.emailConfigured ? 'Configured' : 'Not configured'}</p></div>
          <div className="rounded-lg border p-3"><p className="text-muted-foreground">Workspace</p><p className="font-medium">{String(form.workspace?.name ?? 'TeamRefine Solutions')}</p></div>
          <div className="rounded-lg border p-3"><p className="text-muted-foreground">Plan</p><p className="font-medium">{String(form.workspace?.plan ?? 'Free')}</p></div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          <Save className="mr-1.5 h-4 w-4" /> {save.isPending ? 'Saving…' : 'Save all settings'}
        </Button>
      </div>
    </div>
  )
}
