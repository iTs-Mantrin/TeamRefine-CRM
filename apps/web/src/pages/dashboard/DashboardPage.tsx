import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import {
  AlertTriangle, ArrowRight, Banknote, BriefcaseBusiness, CalendarClock, CheckCircle2,
  CircleDollarSign, ClipboardList, Clock3, Target, TrendingUp, UserPlus, Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, cn, displayName, formatCurrency, formatDate, formatNumber, pickStat, valueOf } from '@/lib/utils'
import type { DataRecord } from '@/types'
import { StatCard } from '@/components/shared/stat-card'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { StatusBadge } from '@/components/shared/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'

const PIE_COLORS = ['#2563eb', '#7c3aed', '#06b6d4', '#f59e0b', '#10b981', '#f43f5e', '#64748b', '#8b5cf6']

function chartData(source: unknown, nameKeys = ['name', 'month', 'label', 'status', 'source']): { name: string; value: number }[] {
  return asArray<DataRecord>(source).map((item) => ({
    name: String(nameKeys.map((key) => item[key]).find(Boolean) ?? '—'),
    value: Number(item.value ?? item.count ?? item.total ?? item.amount ?? 0),
  }))
}

function SectionCard({
  title,
  description,
  actionTo,
  actionLabel = 'View all',
  children,
}: {
  title: string
  description?: string
  actionTo?: string
  actionLabel?: string
  children: ReactNode
}) {
  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription className="mt-1">{description}</CardDescription>}
        </div>
        {actionTo && (
          <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs">
            <Link to={actionTo}>{actionLabel}<ArrowRight className="h-3 w-3" /></Link>
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex-1">{children}</CardContent>
    </Card>
  )
}

function ListRow({
  primary,
  secondary,
  trailing,
  icon: Icon = CircleDollarSign,
  to,
}: {
  primary: string
  secondary?: string
  trailing?: ReactNode
  icon?: LucideIcon
  to?: string
}) {
  const content = (
    <div className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-accent/60">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-medium">{primary}</p>
        {secondary && <p className="truncate text-[11px] text-muted-foreground">{secondary}</p>}
      </div>
      {trailing}
    </div>
  )
  return to ? <Link to={to}>{content}</Link> : content
}

export function DashboardPage() {
  const query = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DataRecord>('/dashboard'),
  })
  const data = useMemo(() => query.data ?? {}, [query.data])
  const loading = query.isLoading

  const stats = useMemo(() => [
    { label: 'Total Leads', value: formatNumber(pickStat(data, ['stats.totalLeads', 'totalLeads', 'leads.total'])), icon: Target, tone: 'blue' as const },
    { label: 'New Leads This Month', value: formatNumber(pickStat(data, ['stats.newLeadsThisMonth', 'newLeadsThisMonth', 'leads.newThisMonth'])), icon: UserPlus, tone: 'violet' as const },
    { label: 'Active Clients', value: formatNumber(pickStat(data, ['stats.activeClients', 'activeClients', 'clients.active'])), icon: Users, tone: 'emerald' as const },
    { label: 'Active Projects', value: formatNumber(pickStat(data, ['stats.activeProjects', 'activeProjects', 'projects.active'])), icon: BriefcaseBusiness, tone: 'amber' as const },
    { label: 'Completed Projects', value: formatNumber(pickStat(data, ['stats.completedProjects', 'completedProjects', 'projects.completed'])), icon: CheckCircle2, tone: 'emerald' as const },
    { label: 'Pending Payments', value: formatCurrency(pickStat(data, ['stats.pendingPayments', 'pendingPayments', 'payments.pending'])), icon: Clock3, tone: 'rose' as const },
    { label: 'Total Revenue', value: formatCurrency(pickStat(data, ['stats.totalRevenue', 'totalRevenue', 'payments.received'])), icon: CircleDollarSign, tone: 'blue' as const },
    { label: 'Upcoming Follow-ups', value: formatNumber(pickStat(data, ['stats.upcomingFollowUps', 'upcomingFollowUps', 'followups.upcoming'])), icon: CalendarClock, tone: 'amber' as const },
  ], [data])

  const funnel = chartData(valueOf(data, ['charts.leadConversion', 'leadConversion', 'analytics.leadConversion', 'funnel']))
  const revenue = chartData(valueOf(data, ['charts.monthlyRevenue', 'monthlyRevenue', 'analytics.monthlyRevenue', 'revenueChart']))
  const projectStatus = chartData(valueOf(data, ['charts.projectStatus', 'projectStatusDistribution', 'analytics.projects.byStatus']))
  const leadSources = chartData(valueOf(data, ['charts.leadsBySource', 'leadsBySource', 'analytics.leads.bySource']))
  const completion = asArray<DataRecord>(valueOf(data, ['charts.projectCompletion', 'projectCompletion', 'projects.completion']))

  const recentLeads = asArray<DataRecord>(valueOf(data, ['recentLeads', 'leads.recent', 'recent.leads']))
  const activities = asArray<DataRecord>(valueOf(data, ['recentActivities', 'activities', 'recent.activities']))
  const followUps = asArray<DataRecord>(valueOf(data, ['upcomingFollowUps', 'followups.upcoming', 'followUps']))
  const attention = asArray<DataRecord>(valueOf(data, ['projectsNeedingAttention', 'attentionProjects', 'projects.needingAttention']))
  const overdueTasks = asArray<DataRecord>(valueOf(data, ['overdueTasks', 'tasks.overdue']))
  const payments = asArray<DataRecord>(valueOf(data, ['recentPayments', 'payments.recent', 'recent.payments']))
  const workflow = asArray<DataRecord>(valueOf(data, ['workflow']))
  const projectHealth = asArray<DataRecord>(valueOf(data, ['projectHealth']))
  const workload = asArray<DataRecord>(valueOf(data, ['workload']))
  const financeSnapshot = valueOf(data, ['financeSnapshot']) as DataRecord | undefined

  if (query.isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Dashboard" description="A live view of your workspace." />
        <Card><ErrorState message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} /></Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Everything happening across your workspace, live."
        actions={
          <Badge variant="outline" className="gap-1.5 bg-card px-2.5 py-1 font-normal">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> Live data
          </Badge>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => <StatCard key={stat.label} {...stat} loading={loading} />)}
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <div>
            <CardTitle>Work queue</CardTitle>
            <CardDescription>Everything needing action, ranked by urgency.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">Needs attention: {formatNumber(pickStat(data, ['workflowSummary.needsAttention']))}</Badge>
            <Badge variant="outline">Due today: {formatNumber(pickStat(data, ['workflowSummary.dueToday']))}</Badge>
            <Badge variant="outline">Overdue: {formatNumber(pickStat(data, ['workflowSummary.overdue']))}</Badge>
            <Badge variant="outline">Approvals: {formatNumber(pickStat(data, ['workflowSummary.awaitingApproval']))}</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3, 4, 5, 6].map((item) => <Skeleton key={item} className="h-20" />)}</div>
          ) : workflow.length === 0 ? (
            <EmptyState title="Your work queue is clear" description="No overdue or approval items right now." icon={<CheckCircle2 className="h-5 w-5" />} />
          ) : (
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {workflow.slice(0, 12).map((item, index) => {
                const priority = String(item.priority ?? 'Medium')
                return (
                  <Link key={String(item.id ?? index)} to={String(item.href ?? '#')} className="flex items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-accent/50">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{String(item.title ?? 'Work item')}</p>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">
                        {String(item.type ?? 'item').replace(/([A-Z])/g, ' $1')} · {formatDate(item.dueDate, 'dd MMM')}
                        {item.owner ? ` · ${String(item.owner)}` : ''}
                      </p>
                    </div>
                    <Badge variant={priority === 'Urgent' ? 'destructive' : priority === 'High' ? 'default' : 'secondary'}>{priority}</Badge>
                  </Link>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <SectionCard title="Lead conversion" description="Pipeline movement by stage" actionTo="/app/leads">
          {loading ? <Skeleton className="h-64 w-full" /> : funnel.length === 0 ? <EmptyState title="No pipeline data yet" /> : (
            <ResponsiveContainer width="100%" height={260}>
              <AreaChart data={funnel} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="funnelFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} interval={0} angle={-20} textAnchor="end" height={60} />
                <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ stroke: '#2563eb', strokeWidth: 1 }} />
                <Area type="monotone" dataKey="value" name="Leads" stroke="#2563eb" strokeWidth={2} fill="url(#funnelFill)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </SectionCard>

        <SectionCard title="Monthly revenue" description="Payments collected over time" actionTo="/app/payments">
          {loading ? <Skeleton className="h-64 w-full" /> : revenue.length === 0 ? <EmptyState title="No revenue data yet" /> : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={revenue} margin={{ top: 10, right: 8, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`} />
                <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                <Bar dataKey="value" name="Revenue" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </SectionCard>

        <SectionCard title="Project status" description="Distribution across delivery stages" actionTo="/app/projects">
          {loading ? <Skeleton className="h-64 w-full" /> : projectStatus.length === 0 ? <EmptyState title="No projects yet" /> : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={projectStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={55} outerRadius={90} paddingAngle={3} stroke="none">
                  {projectStatus.map((entry, index) => <Cell key={`${entry.name}-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </SectionCard>

        <SectionCard title="Leads by source" description="Where your pipeline comes from" actionTo="/app/reports">
          {loading ? <Skeleton className="h-64 w-full" /> : leadSources.length === 0 ? <EmptyState title="No source data yet" /> : (
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={leadSources} layout="vertical" margin={{ top: 10, right: 16, left: 12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} className="stroke-border" />
                <XAxis type="number" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={90} />
                <Tooltip />
                <Bar dataKey="value" name="Leads" fill="#7c3aed" radius={[0, 5, 5, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <SectionCard title="Project health" description="Lowest scoring projects first" actionTo="/app/projects">
          {loading ? <Skeleton className="h-40" /> : projectHealth.length === 0 ? <EmptyState title="No project health data" /> : (
            <div className="space-y-3">
              {projectHealth.slice(0, 5).map((item, index) => (
                <div key={String(item.projectId ?? index)} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{String(item.name ?? 'Project')}</span>
                    <Badge variant={String(item.level) === 'critical' ? 'destructive' : String(item.level) === 'warning' ? 'secondary' : 'default'}>{Number(item.score ?? 0)}</Badge>
                  </div>
                  <Progress value={Number(item.score ?? 0)} indicatorClassName={String(item.level) === 'critical' ? 'bg-rose-500' : String(item.level) === 'warning' ? 'bg-amber-500' : 'bg-emerald-500'} />
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Team workload" description="Active tasks and utilization" actionTo="/app/team">
          {loading ? <Skeleton className="h-40" /> : workload.length === 0 ? <EmptyState title="No workload data" /> : (
            <div className="space-y-3">
              {workload.slice(0, 6).map((item, index) => (
                <div key={String(item.userId ?? index)} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium">{String(item.name ?? 'Team member')}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">{Number(item.activeTasks ?? 0)} tasks · {formatNumber(Number(item.utilization ?? 0))}%</span>
                  </div>
                  <Progress value={Number(item.utilization ?? 0)} />
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Finance snapshot" description="Invoices, expenses and margin" actionTo="/app/invoices">
          {loading ? <Skeleton className="h-40" /> : !financeSnapshot ? <EmptyState title="No finance data" /> : (
            <div className="space-y-2">
              <ListRow icon={CircleDollarSign} primary="Contract value" trailing={<span className="text-xs font-semibold tabular-nums">{formatCurrency(financeSnapshot.contractValue)}</span>} />
              <ListRow icon={Banknote} primary="Collected" trailing={<span className="text-xs font-semibold tabular-nums">{formatCurrency(financeSnapshot.collected)}</span>} />
              <ListRow icon={Clock3} primary="Outstanding" trailing={<span className="text-xs font-semibold tabular-nums">{formatCurrency(financeSnapshot.outstanding)}</span>} />
              <ListRow icon={AlertTriangle} primary="Overdue" trailing={<span className="text-xs font-semibold tabular-nums text-rose-600 dark:text-rose-400">{formatCurrency(financeSnapshot.overdue)}</span>} />
              <ListRow icon={TrendingUp} primary="Profit / margin" trailing={<span className="text-xs font-semibold tabular-nums">{formatCurrency(financeSnapshot.profit)} · {formatNumber(financeSnapshot.margin)}%</span>} />
            </div>
          )}
        </SectionCard>
      </div>

      {completion.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Project completion</CardTitle><CardDescription>Progress across active projects</CardDescription></CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            {completion.slice(0, 8).map((project, index) => (
              <div key={String(project.id ?? index)} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="truncate font-medium">{project.name ?? project.title ?? 'Project'}</span>
                  <span className="tabular-nums text-muted-foreground">{Number(project.progress ?? 0)}%</span>
                </div>
                <Progress value={Number(project.progress ?? 0)} indicatorClassName={index % 2 ? 'bg-violet-500' : 'bg-blue-600'} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 xl:grid-cols-3">
        <SectionCard title="Recent leads" actionTo="/app/leads">
          {loading ? <div className="space-y-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div> : recentLeads.length === 0 ? <EmptyState title="No leads yet" /> : (
            <div className="-mx-2 divide-y divide-border/60">
              {recentLeads.slice(0, 6).map((lead, index) => (
                <ListRow
                  key={String(lead.id ?? index)}
                  icon={Target}
                  primary={String(lead.name ?? lead.company ?? 'Unnamed lead')}
                  secondary={String(lead.company ?? lead.email ?? lead.source ?? '')}
                  trailing={<StatusBadge value={String(lead.status ?? '')} />}
                  to={`/app/leads/${lead.id}`}
                />
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Recent activity" actionTo="/app/activities">
          {loading ? <div className="space-y-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div> : activities.length === 0 ? <EmptyState title="No activity recorded" /> : (
            <div className="-mx-2 divide-y divide-border/60">
              {activities.slice(0, 6).map((activity, index) => (
                <ListRow
                  key={String(activity.id ?? index)}
                  icon={TrendingUp}
                  primary={String(activity.title ?? activity.description ?? activity.type ?? 'Activity')}
                  secondary={String(activity.description ?? activity.entityType ?? '')}
                  trailing={<span className="shrink-0 text-[10px] text-muted-foreground">{formatDate(activity.createdAt, 'dd MMM')}</span>}
                  to="/app/activities"
                />
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Upcoming follow-ups" actionTo="/app/followups">
          {loading ? <div className="space-y-2">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div> : followUps.length === 0 ? <EmptyState title="No follow-ups scheduled" /> : (
            <div className="-mx-2 divide-y divide-border/60">
              {followUps.slice(0, 6).map((item, index) => (
                <ListRow
                  key={String(item.id ?? index)}
                  icon={CalendarClock}
                  primary={String(item.title ?? item.type ?? 'Follow-up')}
                  secondary={formatDate(item.dueDate ?? item.scheduledAt)}
                  trailing={<StatusBadge value={String(item.status ?? 'Pending')} />}
                  to="/app/followups"
                />
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <SectionCard title="Projects needing attention" description="At risk, overdue or blocked" actionTo="/app/projects">
          {loading ? <Skeleton className="h-40" /> : attention.length === 0 ? <EmptyState title="All projects on track" icon={<CheckCircle2 className="h-5 w-5" />} /> : (
            <div className="-mx-2 divide-y divide-border/60">
              {attention.slice(0, 5).map((project, index) => (
                <ListRow
                  key={String(project.id ?? index)}
                  icon={AlertTriangle}
                  primary={String(project.name ?? 'Project')}
                  secondary={formatDate(project.dueDate ?? project.deadline)}
                  trailing={<StatusBadge value={String(project.status ?? '')} />}
                  to={`/app/projects/${project.id}`}
                />
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Overdue tasks" actionTo="/app/tasks">
          {loading ? <Skeleton className="h-40" /> : overdueTasks.length === 0 ? <EmptyState title="No overdue tasks" icon={<CheckCircle2 className="h-5 w-5" />} /> : (
            <div className="-mx-2 divide-y divide-border/60">
              {overdueTasks.slice(0, 5).map((task, index) => (
                <ListRow
                  key={String(task.id ?? index)}
                  icon={ClipboardList}
                  primary={String(task.title ?? 'Task')}
                  secondary={formatDate(task.dueDate)}
                  trailing={<span className={cn('text-[10px] font-medium text-rose-600 dark:text-rose-400')}>Overdue</span>}
                  to="/app/tasks"
                />
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="Recent payments" actionTo="/app/payments">
          {loading ? <Skeleton className="h-40" /> : payments.length === 0 ? <EmptyState title="No payments recorded" /> : (
            <div className="-mx-2 divide-y divide-border/60">
              {payments.slice(0, 5).map((payment, index) => (
                <ListRow
                  key={String(payment.id ?? index)}
                  icon={Banknote}
                  primary={formatCurrency(payment.amount)}
                  secondary={displayName(payment.client ?? payment.project, 'Payment')}
                  trailing={<StatusBadge value={String(payment.status ?? '')} />}
                  to="/app/payments"
                />
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
