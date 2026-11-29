import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { subMonths } from 'date-fns'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CalendarRange } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, cn, formatCurrency, formatNumber, pickStat, valueOf } from '@/lib/utils'
import type { DataRecord } from '@/types'
import { PageHeader } from '@/components/shared/page-header'
import { StatCard } from '@/components/shared/stat-card'
import { ErrorState, EmptyState } from '@/components/shared/empty-state'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const COLORS = ['#2563eb', '#7c3aed', '#06b6d4', '#f59e0b', '#10b981', '#f43f5e', '#64748b']

type ReportTab = 'leads' | 'projects' | 'financial'

const REPORT_CONFIG: Record<ReportTab, { endpoint: string; stats: { label: string; paths: string[]; money?: boolean }[]; chartPaths: string[] }> = {
  leads: {
    endpoint: '/analytics/leads',
    stats: [
      { label: 'Total leads', paths: ['totalLeads', 'totals.leads', 'summary.total'] },
      { label: 'Won', paths: ['won', 'totals.won', 'status.Won'] },
      { label: 'Lost', paths: ['lost', 'totals.lost', 'status.Lost'] },
      { label: 'Conversion rate', paths: ['conversionRate', 'metrics.conversionRate'] },
    ],
    chartPaths: ['byMonth', 'monthly', 'chart', 'trend'],
  },
  projects: {
    endpoint: '/analytics/projects',
    stats: [
      { label: 'Total projects', paths: ['totalProjects', 'totals.projects', 'summary.total'] },
      { label: 'Active', paths: ['active', 'totals.active', 'status.In Progress'] },
      { label: 'Completed', paths: ['completed', 'totals.completed', 'status.Completed'] },
      { label: 'On hold', paths: ['onHold', 'status.On Hold'] },
    ],
    chartPaths: ['byStatus', 'statusDistribution', 'chart', 'byMonth', 'monthly'],
  },
  financial: {
    endpoint: '/analytics/financial',
    stats: [
      { label: 'Contract value', paths: ['contractValue', 'totalContractValue'], money: true },
      { label: 'Received', paths: ['received', 'totalReceived'], money: true },
      { label: 'Outstanding', paths: ['outstanding', 'pending', 'amountDue'], money: true },
      { label: 'Overdue', paths: ['overdue', 'overdueAmount'], money: true },
    ],
    chartPaths: ['monthlyRevenue', 'byMonth', 'monthly', 'chart'],
  },
}

function chartRows(source: unknown): { name: string; value: number }[] {
  return asArray<DataRecord>(source).map((item) => ({
    name: String(item.name ?? item.month ?? item.label ?? item.status ?? item._id ?? '—'),
    value: Number(item.value ?? item.count ?? item.total ?? item.amount ?? 0),
  }))
}

export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>('leads')
  const [from, setFrom] = useState(subMonths(new Date(), 11).toISOString().slice(0, 10))
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10))

  const config = REPORT_CONFIG[tab]
  const report = useQuery({
    queryKey: ['analytics', tab, from, to],
    queryFn: () => api.get<DataRecord>(config.endpoint, { from, to }),
  })

  const data = report.data ?? {}
  const chartSource = config.chartPaths.map((path) => valueOf(data, [path])).find((value) => asArray(value).length > 0)
  const rows = chartRows(chartSource)
  const tableRows = asArray<DataRecord>(chartSource)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports & analytics"
        description="Understand performance across sales, delivery and finance."
        actions={
          <div className="flex items-center gap-2">
            <CalendarRange className="h-4 w-4 text-muted-foreground" />
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="w-[150px]" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="w-[150px]" />
            <Button variant="outline" size="sm" onClick={() => { setFrom(subMonths(new Date(), 11).toISOString().slice(0, 10)); setTo(new Date().toISOString().slice(0, 10)) }}>Reset</Button>
            <Button asChild size="sm">
              <Link to="/app/advanced-reports">Advanced reports</Link>
            </Button>
          </div>
        }
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as ReportTab)}>
        <TabsList>
          <TabsTrigger value="leads">Lead analytics</TabsTrigger>
          <TabsTrigger value="projects">Project analytics</TabsTrigger>
          <TabsTrigger value="financial">Financial analytics</TabsTrigger>
        </TabsList>

        {(Object.keys(REPORT_CONFIG) as ReportTab[]).map((key) => (
          <TabsContent key={key} value={key} className={cn(tab !== key && 'hidden')}>
            {report.isError ? (
              <Card><ErrorState message={getErrorMessage(report.error)} onRetry={() => void report.refetch()} /></Card>
            ) : (
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {config.stats.map((stat, index) => (
                    <StatCard
                      key={stat.label}
                      label={stat.label}
                      value={stat.money ? formatCurrency(pickStat(data, stat.paths)) : formatNumber(pickStat(data, stat.paths))}
                      icon={<CalendarRange className="h-4 w-4" />}
                      tone={(['blue', 'emerald', 'amber', 'violet'] as const)[index]}
                      loading={report.isLoading}
                    />
                  ))}
                </div>

                <Card>
                  <CardHeader>
                    <CardTitle className="capitalize">{tab} trend</CardTitle>
                    <CardDescription>Data for {from} to {to}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    {report.isLoading ? <Skeleton className="h-72 w-full" /> : rows.length === 0 ? <EmptyState title="No analytics data for this range" /> : (
                      <ResponsiveContainer width="100%" height={320}>
                        {tab === 'projects' ? (
                          <PieChart>
                            <Pie data={rows} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={110} paddingAngle={2}>
                              {rows.map((row, index) => <Cell key={`${row.name}-${index}`} fill={COLORS[index % COLORS.length]} />)}
                            </Pie>
                            <Tooltip />
                          </PieChart>
                        ) : tab === 'financial' ? (
                          <BarChart data={rows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                            <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} tickFormatter={(value: number) => `₹${Math.round(value / 1000)}k`} />
                            <Tooltip formatter={(value) => formatCurrency(Number(value))} />
                            <Bar dataKey="value" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={40} />
                          </BarChart>
                        ) : (
                          <LineChart data={rows} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                            <XAxis dataKey="name" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                            <YAxis tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                            <Tooltip />
                            <Line type="monotone" dataKey="value" stroke="#2563eb" strokeWidth={2} dot={{ r: 3 }} />
                          </LineChart>
                        )}
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader><CardTitle>Breakdown</CardTitle></CardHeader>
                  <CardContent className="p-0">
                    {tableRows.length === 0 ? <EmptyState title="No breakdown available" /> : (
                      <Table>
                        <TableHeader><TableRow><TableHead>Category</TableHead><TableHead>Count / value</TableHead><TableHead>Share</TableHead></TableRow></TableHeader>
                        <TableBody>
                          {tableRows.map((row, index) => {
                            const value = Number(row.value ?? row.count ?? row.total ?? row.amount ?? 0)
                            const total = rows.reduce((sum, item) => sum + item.value, 0) || 1
                            return (
                              <TableRow key={`${String(row.name ?? index)}`}>
                                <TableCell className="text-xs font-medium">{String(row.name ?? String(row._id ?? '—'))}</TableCell>
                                <TableCell className="text-xs tabular-nums">{tab === 'financial' ? formatCurrency(value) : formatNumber(value)}</TableCell>
                                <TableCell className="text-xs tabular-nums text-muted-foreground">{Math.round((value / total) * 100)}%</TableCell>
                              </TableRow>
                            )
                          })}
                        </TableBody>
                      </Table>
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
