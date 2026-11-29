import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Building2, Download, Mail, MapPin, Phone, Send } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, downloadFile, fileSize, formatCurrency, formatDate, formatRelative, initials } from '@/lib/utils'
import type { Activity, Client, DataRecord, DocumentRecord, Payment, Project, Quotation } from '@/types'
import { useOne } from '@/hooks/useCrud'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState } from '@/components/shared/empty-state'
import { StatusBadge } from '@/components/shared/status-badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

export function ClientDetailPage() {
  const { id } = useParams()
  const queryClient = useQueryClient()
  const [note, setNote] = useState('')

  const clientQuery = useOne<Client>('clients', id)
  const projects = useQuery({ queryKey: ['client-projects', id], queryFn: () => api.get<unknown>('/projects', { clientId: id, limit: 100 }), enabled: Boolean(id) })
  const quotations = useQuery({ queryKey: ['client-quotations', id], queryFn: () => api.get<unknown>('/quotations', { clientId: id, limit: 100 }), enabled: Boolean(id) })
  const payments = useQuery({ queryKey: ['client-payments', id], queryFn: () => api.get<unknown>('/payments', { clientId: id, limit: 100 }), enabled: Boolean(id) })
  const documents = useQuery({ queryKey: ['client-documents', id], queryFn: () => api.get<unknown>('/documents', { clientId: id, limit: 100 }), enabled: Boolean(id) })
  const activities = useQuery({ queryKey: ['client-activities', id], queryFn: () => api.get<unknown>('/activities', { clientId: id, limit: 100 }), enabled: Boolean(id) })

  const client = clientQuery.data
  const projectList = asArray<Project>(projects.data)
  const quotationList = asArray<Quotation>(quotations.data)
  const paymentList = asArray<Payment>(payments.data)
  const documentList = asArray<DocumentRecord>(documents.data)
  const activityList = asArray<Activity>(activities.data)

  const addNote = async () => {
    if (!id || !note.trim()) return
    try {
      await api.post(`/clients/${id}/notes`, { content: note.trim() })
      setNote('')
      toast.success('Note added')
      void queryClient.invalidateQueries({ queryKey: ['clients', 'detail', id] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const download = async (document: DocumentRecord) => {
    try {
      const blob = await api.getBlob(`/documents/${document.id}/download`)
      downloadFile(blob, document.fileName ?? document.name)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  if (clientQuery.isLoading) {
    return <div className="space-y-4"><Skeleton className="h-8 w-64" /><Skeleton className="h-64 w-full" /></div>
  }
  if (clientQuery.isError || !client) {
    return <Card><EmptyState title="Client not found" description={getErrorMessage(clientQuery.error)} action={<Button asChild variant="outline"><Link to="/app/clients"><ArrowLeft className="mr-1.5 h-4 w-4" />Back to clients</Link></Button>} /></Card>
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={client.name}
        description={[client.company, client.email].filter(Boolean).join(' · ') || 'Client profile'}
        actions={
          <>
            <Button asChild variant="outline" size="sm"><Link to="/app/clients"><ArrowLeft className="h-4 w-4" /> Back</Link></Button>
            <StatusBadge value={client.status ?? 'Active'} />
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Projects', value: projectList.length, icon: Building2 },
          { label: 'Quotations', value: quotationList.length, icon: Send },
          { label: 'Payments', value: formatCurrency(paymentList.reduce((sum, item) => sum + Number(item.amount ?? 0), 0)), icon: Send },
          { label: 'Documents', value: documentList.length, icon: Send },
        ].map((stat) => (
          <Card key={stat.label} className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="mt-2 text-lg font-semibold tabular-nums">{stat.value}</p>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="overview">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          {['overview', 'projects', 'quotations', 'payments', 'documents', 'communication', 'activity', 'notes'].map((tab) => (
            <TabsTrigger key={tab} value={tab} className="capitalize">{tab}</TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Contact information</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-3"><Avatar><AvatarFallback>{initials(client.name)}</AvatarFallback></Avatar><div><p className="text-sm font-medium">{client.name}</p><p className="text-xs text-muted-foreground">{String(client.designation ?? client.company ?? 'Client')}</p></div></div>
                {[
                  { icon: Mail, label: 'Email', value: client.email },
                  { icon: Phone, label: 'Phone', value: client.phone },
                  { icon: MapPin, label: 'Address', value: [client.address, client.city, client.country].filter(Boolean).join(', ') },
                  { icon: Building2, label: 'GSTIN', value: client.gstin },
                ].map((item) => (
                  <div key={item.label} className="flex items-start gap-3 border-t pt-3">
                    <item.icon className="mt-0.5 h-4 w-4 text-muted-foreground" />
                    <div><p className="text-[11px] text-muted-foreground">{item.label}</p><p className="text-xs font-medium">{item.value || '—'}</p></div>
                  </div>
                ))}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Additional details</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div><p className="text-[11px] text-muted-foreground">Source</p><p className="text-xs font-medium">{client.source ?? '—'}</p></div>
                <div><p className="text-[11px] text-muted-foreground">Client since</p><p className="text-xs font-medium">{formatDate(client.createdAt)}</p></div>
                <div><p className="text-[11px] text-muted-foreground">Website</p><p className="text-xs font-medium">{client.website ?? '—'}</p></div>
                {Array.isArray(client.tags) && client.tags.length > 0 && (
                  <div><p className="mb-1.5 text-[11px] text-muted-foreground">Tags</p><div className="flex flex-wrap gap-1.5">{(client.tags as string[]).map((tag) => <Badge key={tag} variant="secondary">{tag}</Badge>)}</div></div>
                )}
                <div><p className="text-[11px] text-muted-foreground">Notes</p><p className="whitespace-pre-line text-xs">{String(client.notes ?? '—')}</p></div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="projects">
          <Card><CardContent className="p-0">{projectList.length === 0 ? <EmptyState title="No projects yet" /> : (
            <Table><TableHeader><TableRow><TableHead>Project</TableHead><TableHead>Status</TableHead><TableHead>Type</TableHead><TableHead>Due</TableHead></TableRow></TableHeader>
              <TableBody>{projectList.map((project) => (
                <TableRow key={String(project.id)}>
                  <TableCell><Link className="text-xs font-medium hover:underline" to={`/app/projects/${project.id}`}>{project.name}</Link></TableCell>
                  <TableCell><StatusBadge value={project.status ?? ''} /></TableCell>
                  <TableCell className="text-xs">{project.type ?? '—'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{formatDate(project.dueDate ?? project.deadline)}</TableCell>
                </TableRow>
              ))}</TableBody></Table>
          )}</CardContent></Card>
        </TabsContent>

        <TabsContent value="quotations">
          <Card><CardContent className="p-0">{quotationList.length === 0 ? <EmptyState title="No quotations" /> : (
            <Table><TableHeader><TableRow><TableHead>Number</TableHead><TableHead>Title</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Total</TableHead></TableRow></TableHeader>
              <TableBody>{quotationList.map((quotation) => (
                <TableRow key={String(quotation.id)}>
                  <TableCell className="text-xs font-medium">{quotation.number ?? quotation.id}</TableCell>
                  <TableCell className="text-xs">{quotation.title ?? '—'}</TableCell>
                  <TableCell><StatusBadge value={quotation.status ?? ''} /></TableCell>
                  <TableCell className="text-right text-xs tabular-nums">{formatCurrency(quotation.total)}</TableCell>
                </TableRow>
              ))}</TableBody></Table>
          )}</CardContent></Card>
        </TabsContent>

        <TabsContent value="payments">
          <Card><CardContent className="p-0">{paymentList.length === 0 ? <EmptyState title="No payments" /> : (
            <Table><TableHeader><TableRow><TableHead>Amount</TableHead><TableHead>Status</TableHead><TableHead>Method</TableHead><TableHead>Date</TableHead></TableRow></TableHeader>
              <TableBody>{paymentList.map((payment) => (
                <TableRow key={String(payment.id)}>
                  <TableCell className="text-xs font-semibold tabular-nums">{formatCurrency(payment.amount)}</TableCell>
                  <TableCell><StatusBadge value={payment.status ?? ''} /></TableCell>
                  <TableCell className="text-xs">{payment.method ?? '—'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{formatDate(payment.paidDate ?? payment.createdAt)}</TableCell>
                </TableRow>
              ))}</TableBody></Table>
          )}</CardContent></Card>
        </TabsContent>

        <TabsContent value="documents">
          <Card><CardContent className="p-0">{documentList.length === 0 ? <EmptyState title="No documents" /> : (
            <Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Category</TableHead><TableHead>Size</TableHead><TableHead>Uploaded</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>{documentList.map((document) => (
                <TableRow key={String(document.id)}>
                  <TableCell className="text-xs font-medium">{document.name}</TableCell>
                  <TableCell className="text-xs">{document.category ?? '—'}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{fileSize(document.size)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{formatDate(document.createdAt)}</TableCell>
                  <TableCell><Button size="icon-sm" variant="ghost" onClick={() => void download(document)}><Download className="h-3.5 w-3.5" /></Button></TableCell>
                </TableRow>
              ))}</TableBody></Table>
          )}</CardContent></Card>
        </TabsContent>

        <TabsContent value="communication">
          <Card><CardContent className="space-y-3 p-5">
            {activityList.length === 0 ? <EmptyState title="No communication logged" /> : activityList.map((activity, index) => (
              <div key={String(activity.id ?? index)} className="flex gap-3 border-b pb-3 last:border-0">
                <Badge variant="outline" className="h-fit">{activity.type ?? 'Note'}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium">{String(activity.summary ?? activity.description ?? 'Interaction')}</p>
                  <p className="text-[11px] text-muted-foreground">{formatRelative(activity.createdAt)}</p>
                </div>
              </div>
            ))}
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="activity">
          <Card><CardContent className="space-y-3 p-5">
            {activityList.length === 0 ? <EmptyState title="No activity yet" /> : activityList.map((activity: DataRecord, index) => (
              <div key={String(activity.id ?? index)} className="flex items-start gap-3">
                <span className="mt-1.5 h-2 w-2 rounded-full bg-primary" />
                <div><p className="text-xs font-medium">{String(activity.title ?? activity.action ?? activity.type ?? 'Activity')}</p><p className="text-[11px] text-muted-foreground">{String(activity.description ?? '')} · {formatRelative(activity.createdAt)}</p></div>
              </div>
            ))}
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="notes">
          <Card>
            <CardHeader><CardTitle>Client notes</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Add a note about this client…" />
              <Button size="sm" disabled={!note.trim()} onClick={() => void addNote()}><Send className="mr-1.5 h-3.5 w-3.5" /> Add note</Button>
              {String(client.notes ?? '') && <div className="rounded-lg bg-muted/50 p-3 text-xs whitespace-pre-line">{String(client.notes)}</div>}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
