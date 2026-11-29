import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Activity, AlertCircle, Boxes, CalendarClock, CheckCircle2, Download, FileText,
  Globe2, MessageCircle, MessageSquare, Moon, RefreshCw, Send, ShieldCheck,
  Sun, Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { portalApi, getErrorMessage } from '@/lib/api'
import { useTheme } from '@/context/ThemeContext'
import {
  asArray, displayName, downloadFile, fileSize, formatCurrency, formatDate,
  formatRelative, percent, valueOf,
} from '@/lib/utils'
import type { DataRecord } from '@/types'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState } from '@/components/shared/empty-state'
import { StatusBadge } from '@/components/shared/status-badge'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'

type PortalTab = 'overview' | 'milestones' | 'tasks' | 'updates' | 'documents' | 'quotations' | 'payments' | 'engage' | 'notifications'

const ALL_TABS: PortalTab[] = ['overview', 'milestones', 'tasks', 'updates', 'documents', 'quotations', 'payments', 'engage', 'notifications']

const TAB_ICONS: Record<PortalTab, LucideIcon> = {
  overview: Activity,
  milestones: CheckCircle2,
  tasks: CalendarClock,
  updates: MessageSquare,
  documents: FileText,
  quotations: Send,
  payments: Wallet,
  engage: MessageCircle,
  notifications: AlertCircle,
}

const ENGAGE_FORMS: Record<string, { title: string; description: string; endpoint: string; fields: FieldDef[] }> = {
  feedback: {
    title: 'Share feedback',
    description: 'Tell us how the project is going.',
    endpoint: '/feedback',
    fields: [
      { name: 'rating', label: 'Rating (1–5)', type: 'number', required: true },
      { name: 'title', label: 'Subject' },
      { name: 'message', label: 'Your feedback', type: 'textarea', required: true },
    ],
  },
  message: {
    title: 'Send a message',
    description: 'Your project manager will be notified.',
    endpoint: '/messages',
    fields: [
      { name: 'subject', label: 'Subject' },
      { name: 'message', label: 'Message', type: 'textarea', required: true },
    ],
  },
  question: {
    title: 'Ask a question',
    description: 'Get clarity on anything about your project.',
    endpoint: '/questions',
    fields: [
      { name: 'question', label: 'Your question', type: 'textarea', required: true },
    ],
  },
  revision: {
    title: 'Request a revision',
    description: 'Describe what you would like changed.',
    endpoint: '/revision-requests',
    fields: [
      { name: 'title', label: 'Title', required: true },
      { name: 'description', label: 'Details', type: 'textarea', required: true },
      { name: 'priority', label: 'Priority', type: 'select', options: ['Low', 'Medium', 'High'] },
    ],
  },
}

const ENGAGE_SECTION: Record<string, string> = {
  feedback: 'feedback',
  message: 'messages',
  question: 'messages',
  revision: 'feedback',
}

export function PortalPage() {
  const { token = '' } = useParams()
  const queryClient = useQueryClient()
  const { resolvedTheme, toggleTheme } = useTheme()
  const [tab, setTab] = useState<PortalTab>('overview')
  const [engageForm, setEngageForm] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const base = `/portal/${token}`

  const overview = useQuery({
    queryKey: ['portal', token, 'overview'],
    queryFn: () => portalApi.get<DataRecord>(token, base),
    enabled: Boolean(token),
    retry: false,
  })

  const overviewData = overview.data ?? {}
  const project = (valueOf(overviewData, ['project', 'data.project']) ?? overviewData) as DataRecord
  const sections = asArray<string>(
    valueOf(overviewData, ['sections', 'allowedSections', 'portal.sections', 'project.sections']),
  ).map(String)
  const hasSection = (section: string) => sections.includes(section)
  const engageAllowed = (key: string) => {
    const section = ENGAGE_SECTION[key] ?? key
    if (!hasSection(section)) return false
    return section === 'feedback' ? overviewData.allowFeedback !== false : overviewData.allowMessages !== false
  }

  const usePortalList = (path: string, section?: string) => useQuery({
    queryKey: ['portal', token, path],
    queryFn: () => portalApi.get<unknown>(token, `${base}${path}`),
    enabled: Boolean(token) && overview.isSuccess && (!section || hasSection(section)),
  })

  const milestones = usePortalList('/milestones', 'milestones')
  const tasks = usePortalList('/tasks', 'tasks')
  const updates = usePortalList('/updates', 'updates')
  const documents = usePortalList('/documents', 'documents')
  const quotations = usePortalList('/quotations', 'quotations')
  const payments = usePortalList('/payments', 'payments')
  const notifications = usePortalList('/notifications', 'notifications')
  const projects = usePortalList('/projects', 'projects')

  const milestoneList = asArray<DataRecord>(milestones.data)
  const taskList = asArray<DataRecord>(tasks.data)
  const updateList = asArray<DataRecord>(updates.data)
  const documentList = asArray<DataRecord>(documents.data)
  const quotationList = asArray<DataRecord>(quotations.data)
  const paymentList = asArray<DataRecord>(payments.data)
  const notificationList = asArray<DataRecord>(notifications.data)
  const projectList = asArray<DataRecord>(projects.data)

  const approveMutation = useMutation({
    mutationFn: (milestoneId: string) => portalApi.post(token, `${base}/milestones/${milestoneId}/approve`, {}),
    onSuccess: () => {
      toast.success('Milestone approved')
      void queryClient.invalidateQueries({ queryKey: ['portal', token] })
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const submitEngage = async (values: DataRecord) => {
    const form = engageForm ? ENGAGE_FORMS[engageForm] : null
    if (!form) return
    setSubmitting(true)
    try {
      const payload: DataRecord = {
        ...values,
        authorName: String(values.authorName ?? valueOf(overviewData, ['client.name']) ?? 'Client'),
      }
      await portalApi.post(token, `${base}${form.endpoint}`, payload)
      toast.success('Sent successfully')
      setEngageForm(null)
      void queryClient.invalidateQueries({ queryKey: ['portal', token] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  const download = async (document: DataRecord) => {
    try {
      const blob = await portalApi.getBlob(token, `${base}/documents/${String(document.id)}/download`)
      downloadFile(blob, String(document.fileName ?? document.name ?? 'document'))
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const tabs: PortalTab[] = ALL_TABS
    .filter((item) => item === 'overview'
      || (item === 'engage' ? Object.keys(ENGAGE_FORMS).some(engageAllowed) : hasSection(item)))

  if (!token) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="max-w-md text-center"><CardContent className="p-8"><EmptyState title="Invalid portal link" description="This link does not include an access token." /></CardContent></Card>
      </div>
    )
  }

  if (overview.isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="h-16 bg-navy-950" />
        <div className="mx-auto max-w-6xl space-y-4 p-6">{[1, 2, 3].map((item) => <Skeleton key={item} className="h-40 w-full" />)}</div>
      </div>
    )
  }

  if (overview.isError || !overview.data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <Card className="max-w-md border-amber-500/30">
          <CardContent className="space-y-3 p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"><ShieldCheck className="h-6 w-6" /></div>
            <div>
              <h1 className="text-lg font-semibold">This portal link is unavailable</h1>
              <p className="mt-2 text-sm text-muted-foreground">It may be invalid, expired or disabled. Please request a fresh link from your project manager.</p>
            </div>
            <p className="rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">{getErrorMessage(overview.error)}</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-navy-950 text-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-blue-400 to-blue-600"><Boxes className="h-4 w-4" /></div>
            <div>
              <p className="text-sm font-semibold">{displayName(project.client, 'Client Portal')}</p>
              <p className="text-xs uppercase tracking-widest text-slate-400">TeamRefine Portal</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" className="text-slate-300 hover:bg-white/10 hover:text-white" onClick={toggleTheme} aria-label="Toggle theme">
            {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-primary">Project overview</p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{String(project.name ?? 'Your Project')}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{String(project.description ?? 'Follow progress, documents and updates in one place.')}</p>
            </div>
            <StatusBadge value={String(project.status ?? overviewData.status ?? 'In Progress')} />
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Progress', value: `${percent(project.progress ?? overviewData.progress)}%`, icon: Activity },
              { label: 'Project manager', value: displayName(project.manager ?? overviewData.manager), icon: Globe2 },
              { label: 'Start date', value: formatDate(project.startDate ?? overviewData.startDate), icon: CalendarClock },
              { label: 'Due date', value: formatDate(project.dueDate ?? project.deadline ?? overviewData.dueDate), icon: CalendarClock },
            ].map((item) => (
              <Card key={item.label} className="p-4">
                <div className="flex items-center justify-between"><p className="text-xs text-muted-foreground">{item.label}</p><item.icon className="h-4 w-4 text-muted-foreground" /></div>
                <p className="mt-2 truncate text-base font-semibold">{item.value}</p>
              </Card>
            ))}
          </div>
          <Card className="mt-4">
            <CardContent className="p-4">
              <div className="mb-2 flex justify-between text-xs"><span className="font-medium">Overall completion</span><span className="tabular-nums text-muted-foreground">{percent(project.progress ?? overviewData.progress)}%</span></div>
              <Progress value={percent(project.progress ?? overviewData.progress)} />
            </CardContent>
          </Card>
        </div>

        <Tabs value={tab} onValueChange={(value) => setTab(value as PortalTab)}>
          <div className="scrollbar-thin overflow-x-auto">
            <TabsList className="w-max justify-start">
              {tabs.map((item) => {
                const Icon = TAB_ICONS[item]
                return <TabsTrigger key={item} value={item} className="capitalize"><Icon className="mr-1.5 h-3.5 w-3.5" />{item}</TabsTrigger>
              })}
            </TabsList>
          </div>

          <TabsContent value="overview" className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Project details</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-xs">
                {[
                  ['Status', String(project.status ?? overviewData.status ?? '—')],
                  ['Type', String(project.type ?? '—')],
                  ['Manager', displayName(project.manager ?? overviewData.manager)],
                  ...((hasSection('payments') || hasSection('quotations'))
                    ? [['Budget', project.budget ? formatCurrency(project.budget) : '—']]
                    : []),
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between border-b pb-2 last:border-0"><span className="text-muted-foreground">{label}</span><span className="font-medium">{value}</span></div>
                ))}
              </CardContent>
            </Card>
            {hasSection('updates') && (
              <Card>
                <CardHeader><CardTitle>Recent updates</CardTitle><CardDescription>Latest news from your project team.</CardDescription></CardHeader>
                <CardContent className="space-y-3">
                  {updateList.length === 0 ? <EmptyState title="No updates yet" /> : updateList.slice(0, 4).map((update, index) => (
                    <div key={String(update.id ?? index)} className="rounded-lg border p-3">
                      <p className="text-sm font-semibold">{String(update.title ?? 'Update')}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{String(update.description ?? update.content ?? update.message ?? '')}</p>
                      <p className="mt-1.5 text-xs text-muted-foreground">{formatRelative(update.createdAt)}</p>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="milestones">
            {overviewData.allowMilestoneApproval === false ? (
              <Card><CardContent className="p-4 text-xs text-muted-foreground">Milestone approval is currently disabled for this portal.</CardContent></Card>
            ) : null}
            <Card>
              <CardHeader><CardTitle>Milestones</CardTitle><CardDescription>Approve completed milestones as they are delivered.</CardDescription></CardHeader>
              <CardContent>
                {milestones.isLoading ? <Skeleton className="h-48 w-full" /> : milestoneList.length === 0 ? <EmptyState title="No milestones yet" /> : (
                  <div className="relative space-y-3 pl-6 before:absolute before:bottom-4 before:left-[7px] before:top-4 before:w-px before:bg-border">
                    {milestoneList.map((milestone, index) => (
                      <div key={String(milestone.id ?? index)} className="relative">
                        <span className={`absolute -left-[22px] top-3 h-3.5 w-3.5 rounded-full border-2 border-background ${milestone.status === 'Approved' ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`} />
                        <div className="flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <p className="text-sm font-medium">{String(milestone.name ?? milestone.title ?? 'Milestone')}</p>
                            {milestone.description && <p className="mt-1 text-xs text-muted-foreground">{String(milestone.description)}</p>}
                            <div className="mt-2 flex items-center gap-2"><StatusBadge value={String(milestone.status ?? 'Pending')} /><span className="text-xs text-muted-foreground">Due {formatDate(milestone.dueDate)}</span></div>
                          </div>
                          {milestone.status !== 'Approved' && (
                            <Button size="sm" disabled={approveMutation.isPending} onClick={() => approveMutation.mutate(String(milestone.id))}>
                              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" /> Approve
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="tasks">
            <Card>
              <CardHeader><CardTitle>Tasks</CardTitle><CardDescription>Tasks shared with you for this project.</CardDescription></CardHeader>
              <CardContent>
                {tasks.isLoading ? <Skeleton className="h-48 w-full" /> : taskList.length === 0 ? <EmptyState title="No shared tasks" /> : (
                  <div className="space-y-2">
                    {taskList.map((task, index) => (
                      <div key={String(task.id ?? index)} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                        <div className="min-w-0"><p className="truncate text-xs font-medium">{String(task.title ?? 'Task')}</p><p className="text-xs text-muted-foreground">Due {formatDate(task.dueDate)}</p></div>
                        <StatusBadge value={String(task.status ?? 'To Do')} />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="updates">
            <Card>
              <CardHeader><CardTitle>Project updates</CardTitle></CardHeader>
              <CardContent>
                {updates.isLoading ? <Skeleton className="h-48 w-full" /> : updateList.length === 0 ? <EmptyState title="No updates yet" /> : (
                  <div className="space-y-3">
                    {updateList.map((update, index) => (
                      <div key={String(update.id ?? index)} className="rounded-xl border p-4">
                        <div className="flex items-start justify-between gap-3"><p className="text-sm font-semibold">{String(update.title ?? 'Update')}</p><span className="shrink-0 text-xs text-muted-foreground">{formatRelative(update.createdAt)}</span></div>
                        <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">{String(update.content ?? update.message ?? '')}</p>
                        {update.progress !== undefined && <div className="mt-3"><Progress value={percent(update.progress)} className="h-1.5" /><p className="mt-1 text-xs text-muted-foreground">{percent(update.progress)}% complete</p></div>}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="documents">
            <Card>
              <CardHeader><CardTitle>Documents</CardTitle><CardDescription>Download files shared by your project team.</CardDescription></CardHeader>
              <CardContent>
                {documents.isLoading ? <Skeleton className="h-48 w-full" /> : documentList.length === 0 ? <EmptyState title="No documents shared" /> : (
                  <div className="space-y-2">
                    {documentList.map((document, index) => (
                      <div key={String(document.id ?? index)} className="flex items-center gap-3 rounded-lg border p-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><FileText className="h-4 w-4" /></div>
                        <div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{String(document.name ?? 'Document')}</p><p className="text-xs text-muted-foreground">{fileSize(Number(document.size))}</p></div>
                        <Button size="icon-sm" variant="outline" onClick={() => void download(document)}><Download className="h-3.5 w-3.5" /></Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="quotations">
            <Card>
              <CardHeader><CardTitle>Quotations</CardTitle></CardHeader>
              <CardContent>
                {quotations.isLoading ? <Skeleton className="h-40 w-full" /> : quotationList.length === 0 ? <EmptyState title="No quotations" /> : (
                  <div className="space-y-2">
                    {quotationList.map((quotation, index) => (
                      <div key={String(quotation.id ?? index)} className="flex items-center justify-between rounded-lg border p-3">
                        <div><p className="text-xs font-medium">{String(quotation.number ?? quotation.title ?? 'Quotation')}</p><p className="text-xs text-muted-foreground">{formatDate(quotation.createdAt)}</p></div>
                        <div className="text-right"><p className="text-xs font-semibold tabular-nums">{formatCurrency(quotation.total)}</p><StatusBadge value={String(quotation.status ?? 'Draft')} /></div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="payments">
            <Card>
              <CardHeader><CardTitle>Payments</CardTitle></CardHeader>
              <CardContent>
                {payments.isLoading ? <Skeleton className="h-40 w-full" /> : paymentList.length === 0 ? <EmptyState title="No payment records" /> : (
                  <div className="space-y-2">
                    {paymentList.map((payment, index) => (
                      <div key={String(payment.id ?? index)} className="flex items-center justify-between rounded-lg border p-3">
                        <div><p className="text-xs font-medium">{formatCurrency(payment.amount)}</p><p className="text-xs text-muted-foreground">{formatDate(payment.paidDate ?? payment.dueDate)}</p></div>
                        <StatusBadge value={String(payment.status ?? 'Pending')} />
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="engage">
            <div className="grid gap-4 sm:grid-cols-2">
              {Object.entries(ENGAGE_FORMS).filter(([key]) => engageAllowed(key)).map(([key, form]) => (
                <Card key={key} className="cursor-pointer transition-shadow hover:shadow-lg" onClick={() => setEngageForm(key)}>
                  <CardHeader>
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><MessageCircle className="h-4 w-4" /></div>
                    <CardTitle className="mt-2">{form.title}</CardTitle>
                    <CardDescription>{form.description}</CardDescription>
                  </CardHeader>
                </Card>
              ))}
            </div>
            {hasSection('projects') && projectList.length > 0 && (
              <Card className="mt-4">
                <CardHeader><CardTitle>Other projects</CardTitle></CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {projectList.map((item, index) => <Badge key={String(item.id ?? index)} variant="outline">{String(item.name ?? 'Project')}</Badge>)}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="notifications">
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <div><CardTitle>Notifications</CardTitle><CardDescription>Messages from your project team.</CardDescription></div>
                <Button size="sm" variant="outline" onClick={() => void queryClient.invalidateQueries({ queryKey: ['portal', token] })}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh</Button>
              </CardHeader>
              <CardContent>
                {notifications.isLoading ? <Skeleton className="h-40 w-full" /> : notificationList.length === 0 ? <EmptyState title="No notifications" /> : (
                  <div className="space-y-2">
                    {notificationList.map((notification, index) => (
                      <div key={String(notification.id ?? index)} className="flex items-start gap-3 rounded-lg border p-3">
                        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${notification.read || notification.isRead ? 'bg-muted-foreground/30' : 'bg-primary'}`} />
                        <div><p className="text-xs font-medium">{String(notification.title ?? 'Notification')}</p><p className="text-xs text-muted-foreground">{String(notification.message ?? '')}</p><p className="mt-1 text-xs text-muted-foreground">{formatRelative(notification.createdAt)}</p></div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        Secure client portal · Powered by TeamRefine
      </footer>

      <EntityDialog
        open={Boolean(engageForm)}
        onOpenChange={(open) => !open && setEngageForm(null)}
        title={engageForm ? ENGAGE_FORMS[engageForm].title : ''}
        description={engageForm ? ENGAGE_FORMS[engageForm].description : ''}
        fields={engageForm ? ENGAGE_FORMS[engageForm].fields : []}
        onSubmit={submitEngage}
        loading={submitting}
      />
    </div>
  )
}
