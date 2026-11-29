import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { subMonths } from 'date-fns'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CalendarRange } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, formatCurrency, formatNumber, pickStat } from '@/lib/utils'
import type { DataRecord } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { StatCard } from '@/components/shared/stat-card'
import { EmptyState, ErrorState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const COLORS = ['#2563eb', '#7c3aed', '#06b6d4', '#f59e0b', '#10b981', '#f43f5e', '#64748b']

type ReportKey = 'conversion-funnel' | 'revenue-forecast' | 'project-health' | 'client-lifetime-value' | 'team-performance' | 'sla'

const REPORTS: { key: ReportKey; label: string; endpoint: string; withDate?: boolean; stats: { label: string; paths: string[]; money?: boolean }[]; listPaths: string[]; chartType: 'bar' | 'line' | 'pie' }[] = [
  { key: 'conversion-funnel', label: 'Conversion funnel', endpoint: '/analytics-advanced/conversion-funnel', withDate: true, chartType: 'bar', stats: [{ label: 'Leads', paths: ['totalLeads', 'leads', 'summary.totalLeads'] }, { label: 'Qualified', paths: ['qualified', 'summary.qualified'] }, { label: 'Won', paths: ['won', 'summary.won'] }, { label: 'Conversion rate', paths: ['conversionRate', 'summary.conversionRate'] }], listPaths: ['stages', 'funnel', 'data', 'breakdown'] },
  { key: 'revenue-forecast', label: 'Revenue forecast', endpoint: '/analytics-advanced/revenue-forecast', withDate: true, chartType: 'line', stats: [{ label: 'Forecast', paths: ['forecast', 'totalForecast', 'summary.forecast'], money: true }, { label: 'Pipeline', paths: ['pipeline', 'summary.pipeline'], money: true }, { label: 'Actual', paths: ['actual', 'summary.actual'], money: true }, { label: 'Growth', paths: ['growthRate', 'summary.growthRate'] }], listPaths: ['forecast', 'series', 'months', 'data'] },
  { key: 'project-health', label: 'Project health', endpoint: '/analytics-advanced/project-health', chartType: 'pie', stats: [{ label: 'Total projects', paths: ['total', 'totalProjects', 'summary.total'] }, { label: 'Healthy', paths: ['healthy', 'summary.healthy'] }, { label: 'At risk', paths: ['atRisk', 'summary.atRisk'] }, { label: 'Critical', paths: ['critical', 'summary.critical'] }], listPaths: ['projects', 'distribution', 'data', 'breakdown'] },
  { key: 'client-lifetime-value', label: 'Client LTV', endpoint: '/analytics-advanced/client-lifetime-value', withDate: true, chartType: 'bar', stats: [{ label: 'Avg LTV', paths: ['averageLtv', 'avgLtv', 'summary.average'], money: true }, { label: 'Top LTV', paths: ['topLtv', 'summary.top'], money: true }, { label: 'Clients', paths: ['totalClients', 'clients', 'summary.clients'] }, { label: 'Revenue', paths: ['totalRevenue', 'revenue', 'summary.revenue'], money: true }], listPaths: ['clients', 'segments', 'data'] },
  { key: 'team-performance', label: 'Team performance', endpoint: '/analytics-advanced/team-performance', withDate: true, chartType: 'bar', stats: [{ label: 'Members', paths: ['members', 'teamSize', 'summary.members'] }, { label: 'Tasks done', paths: ['tasksCompleted', 'completed', 'summary.completed'] }, { label: 'On-time rate', paths: ['onTimeRate', 'summary.onTimeRate'] }, { label: 'Utilization', paths: ['utilization', 'summary.utilization'] }], listPaths: ['members', 'team', 'data'] },
  { key: 'sla', label: 'SLA', endpoint: '/analytics-advanced/sla', withDate: true, chartType: 'line', stats: [{ label: 'Met', paths: ['met', 'slaMet', 'summary.met'] }, { label: 'Breached', paths: ['breached', 'slaBreached', 'summary.breached'] }, { label: 'Compliance', paths: ['complianceRate', 'summary.complianceRate'] }, { label: 'Avg response', paths: ['avgResponseTime', 'summary.avgResponseTime'] }], listPaths: ['timeline', 'items', 'data', 'breaches'] },
]

function toRows(source: unknown): DataRecord[] {
  if (Array.isArray(source)) return source as DataRecord[]
  if (source && typeof source === 'object') {
    const rec = source as Record<string, unknown>
    return asArray<DataRecord>(rec.data ?? rec.items ?? rec.rows ?? rec.series ?? rec.stages ?? rec.clients ?? rec.members ?? rec.timeline ?? rec.projects ?? rec.distribution)
  }
  return []
}

function chartRows(rows: DataRecord[]): { name: string; value: number }[] {
  return rows.map((row, i) => ({
    name: String(row.name ?? row.label ?? row.stage ?? row.month ?? row.date ?? row.member ?? row.client ?? row.status ?? `#${i + 1}`),
    value: Number(row.value ?? row.count ?? row.total ?? row.amount ?? row.revenue ?? row.forecast ?? row.actual ?? row.rate ?? 0),
  }))
}

function renderValue(value: unknown): string {
  if (value == null) return '—'
  if (typeof value === 'number') return formatNumber(value)
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

export function AdvancedReportsPage() {
  const [tab, setTab] = useState<ReportKey>('conversion-funnel')
  const [from, setFrom] = useState(subMonths(new Date(), 5).toISOString().slice(0, 10))
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10))

  const active = REPORTS.find((r) => r.key === tab) ?? REPORTS[0]
  const report = useQuery({
    queryKey: ['analytics-advanced', tab, from, to],
    queryFn: () => api.get<DataRecord>(active.endpoint, active.withDate ? { from, to } : undefined),
  })

  const data = report.data ?? {}
  const listSource = active.listPaths.map((p) => (data as Record<string, unknown>)[p]).find((v) => Array.isArray(v) || (v && typeof v === 'object'))
  const rows = toRows(listSource)
  const chartData = chartRows(rows)
  const tableCols = rows.length ? Object.keys(rows[0]).slice(0, 6) : []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Advanced reports"
        description="Deep analytics across funnel, revenue, project health, LTV, team performance and SLA."
        actions={active.withDate ? (
          <div className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-muted-foreground" />
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-[150px]" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-[150px]" />
            <Button variant="outline" size="sm" onClick={() => { setFrom(subMonths(new Date(), 5).toISOString().slice(0, 10)); setTo(new Date().toISOString().slice(0, 10)) }}>Reset</Button>
          </div>
        ) : undefined}
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as ReportKey)}>
        <TabsList className="flex h-auto flex-wrap justify-start">
          {REPORTS.map((r) => <TabsTrigger key={r.key} value={r.key}>{r.label}</TabsTrigger>)}
        </TabsList>

        {REPORTS.map((r) => (
          <TabsContent key={r.key} value={r.key} className={tab !== r.key ? 'hidden' : ''}>
            {report.isError ? <Card><ErrorState message={getErrorMessage(report.error)} onRetry={() => void report.refetch()} /></Card> : (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {r.stats.map((stat, index) => (
                    <StatCard key={stat.label} label={stat.label} value={stat.money ? formatCurrency(pickStat(data, stat.paths)) : formatNumber(pickStat(data, stat.paths))} icon={<CalendarRange className="h-4 w-4" />} tone={(['blue', 'emerald', 'amber', 'violet'] as const)[index]} loading={report.isLoading} />
                  ))}
                </div>

                <Card>
                  <CardHeader><CardTitle>{r.label} chart</CardTitle><CardDescription>{r.withDate ? `Data for ${from} to ${to}` : 'Current snapshot'}</CardDescription></CardHeader>
                  <CardContent>
                    {report.isLoading ? <Skeleton className="h-72 w-full" /> : chartData.length === 0 ? <EmptyState title="No chart data available" /> : (
                      <ResponsiveContainer width="100%" height={320}>
                        {r.chartType === 'pie' ? (
                          <PieChart><Pie data={chartData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={110}>{chartData.map((row, i) => <Cell key={`${row.name}-${i}`} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /></PieChart>
                        ) : r.chartType === 'line' ? (
                          <LineChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                            <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                            <Tooltip />
                            <Line type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
                          </LineChart>
                        ) : (
                          <BarChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                            <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                            <Tooltip />
                            <Bar dataKey="value" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={40} />
                          </BarChart>
                        )}
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader><CardTitle>Details</CardTitle></CardHeader>
                  <CardContent className="p-0">
                    {report.isLoading ? <div className="p-4"><Skeleton className="h-32 w-full" /></div> : rows.length === 0 ? <EmptyState title="No detailed data available" /> : (
                      <div className="overflow-auto">
                        <Table>
                          <TableHeader><TableRow>{tableCols.map((col) => <TableHead key={col} className="capitalize">{col.replace(/([A-Z_])/g, ' $1')}</TableHead>)}</TableRow></TableHeader>
                          <TableBody>{rows.map((row, i) => <TableRow key={String(row.id ?? i)}>{tableCols.map((col) => <TableCell key={col} className="text-xs">{renderValue(row[col])}</TableCell>)}</TableRow>)}</TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </div>
  )
}
