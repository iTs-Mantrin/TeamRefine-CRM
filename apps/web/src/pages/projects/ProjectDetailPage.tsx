import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ArrowLeft, Check, Clipboard, Copy, ExternalLink, FileText, Globe2, Link2,
  RefreshCw, Send, ShieldCheck, Trash2,
} from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, displayName, downloadFile, formatCurrency, formatDate, formatRelative, percent } from '@/lib/utils'
import type { DataRecord, DocumentRecord, Milestone, PortalAccess, Project, ProjectUpdate, Task } from '@/types'
import { useOne } from '@/hooks/useCrud'
import { PageHeader } from '@/components/shared/page-header'
import { EmptyState } from '@/components/shared/empty-state'
import { StatusBadge } from '@/components/shared/status-badge'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Progress } from '@/components/ui/progress'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

const PORTAL_SECTIONS = ['overview', 'projects', 'milestones', 'tasks', 'updates', 'documents', 'quotations', 'payments', 'feedback', 'messages', 'notifications', 'interactions', 'team'] as const

export function ProjectDetailPage() {
  const { id } = useParams()
  const queryClient = useQueryClient()
  const [updateTitle, setUpdateTitle] = useState('')
  const [updateContent, setUpdateContent] = useState('')
  const [updateProgress, setUpdateProgress] = useState('')
  const [updateVisible, setUpdateVisible] = useState(true)
  const [expiry, setExpiry] = useState('')
  const [revokeOpen, setRevokeOpen] = useState(false)

  const projectQuery = useOne<Project>('projects', id)
  const tasks = useQuery({ queryKey: ['project-tasks', id], queryFn: () => api.get<unknown>('/tasks', { projectId: id, limit: 200 }), enabled: Boolean(id) })
  const milestones = useQuery({ queryKey: ['project-milestones', id], queryFn: () => api.get<unknown>('/milestones', { projectId: id, limit: 200 }), enabled: Boolean(id) })
  const updates = useQuery({ queryKey: ['project-updates', id], queryFn: () => api.get<unknown>(`/projects/${id}/updates`), enabled: Boolean(id) })
  const documents = useQuery({ queryKey: ['project-documents', id], queryFn: () => api.get<unknown>('/documents', { projectId: id, limit: 200 }), enabled: Boolean(id) })
  const activities = useQuery({ queryKey: ['project-activities', id], queryFn: () => api.get<unknown>('/activities', { projectId: id, limit: 100 }), enabled: Boolean(id) })
  const portalQuery = useQuery({
    queryKey: ['portal-access', id],
    queryFn: () => api.get<unknown>('/portal-access', { projectId: id }),
    enabled: Boolean(id),
  })

  const project = projectQuery.data
  const taskList = asArray<Task>(tasks.data)
  const milestoneList = asArray<Milestone>(milestones.data)
  const updateList = asArray<ProjectUpdate>(updates.data)
  const documentList = asArray<DocumentRecord>(documents.data)
  const activityList = asArray<DataRecord>(activities.data)

  const portalRecords = asArray<PortalAccess>(portalQuery.data)
  const portal = portalRecords[0] ?? ((portalQuery.data as PortalAccess | undefined)?.token ? (portalQuery.data as PortalAccess) : undefined)

  const postUpdate = useMutation({
    mutationFn: (body: DataRecord) => api.post(`/projects/${id}/updates`, body),
    onSuccess: () => {
      toast.success('Update posted')
      setUpdateTitle(''); setUpdateContent(''); setUpdateProgress('')
      void queryClient.invalidateQueries({ queryKey: ['project-updates', id] })
      void queryClient.invalidateQueries({ queryKey: ['projects', 'detail', id] })
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const createPortal = useMutation({
    mutationFn: () => api.post<PortalAccess>('/portal-access', { projectId: id }),
    onSuccess: () => { toast.success('Portal access created'); void queryClient.invalidateQueries({ queryKey: ['portal-access', id] }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const updatePortal = useMutation({
    mutationFn: (body: DataRecord) => api.put(`/portal-access/${portal?.id ?? portal?.token}`, body),
    onSuccess: () => { toast.success('Portal settings saved'); void queryClient.invalidateQueries({ queryKey: ['portal-access', id] }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const regeneratePortal = useMutation({
    mutationFn: () => api.post(`/portal-access/${portal?.id}/regenerate`, {}),
    onSuccess: () => { toast.success('Portal token regenerated'); void queryClient.invalidateQueries({ queryKey: ['portal-access', id] }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const revokePortal = useMutation({
    mutationFn: () => api.delete(`/portal-access/${portal?.id}`),
    onSuccess: () => { toast.success('Portal access revoked'); setRevokeOpen(false); void queryClient.invalidateQueries({ queryKey: ['portal-access', id] }) },
    onError: (error) => toast.error(getErrorMessage(error)),
  })

  const portalUrl = portal?.url ?? (portal?.token ? `${window.location.origin}/portal/${portal.token}` : '')

  const toggleSection = (section: string, value: boolean) => {
    const sections = { ...(portal?.sections ?? {}) }
    sections[section] = value
    updatePortal.mutate({ sections })
  }

  if (projectQuery.isLoading) return <div className="space-y-4"><Skeleton className="h-8 w-72" /><Skeleton className="h-80 w-full" /></div>
  if (projectQuery.isError || !project) {
    return <Card><EmptyState title="Project not found" description={getErrorMessage(projectQuery.error)} action={<Button asChild variant="outline"><Link to="/app/projects"><ArrowLeft className="mr-1.5 h-4 w-4" />Back to projects</Link></Button>} /></Card>
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={project.name}
        description={`${displayName(project.client ?? project.clientId)} · ${project.type ?? 'Project'}`}
        actions={
          <>
            <Button asChild variant="outline" size="sm"><Link to="/app/projects"><ArrowLeft className="h-4 w-4" /> Back</Link></Button>
            <StatusBadge value={project.status ?? ''} />
            {project.priority && <Badge variant="outline">{project.priority}</Badge>}
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Progress', value: `${percent(project.progress)}%` },
          { label: 'Budget', value: project.budget ? formatCurrency(project.budget) : '—' },
          { label: 'Start date', value: formatDate(project.startDate) },
          { label: 'Due date', value: formatDate(project.dueDate ?? project.deadline) },
        ].map((item) => (
          <Card key={item.label} className="p-4">
            <p className="text-xs text-muted-foreground">{item.label}</p>
            <p className="mt-1.5 text-lg font-semibold tabular-nums">{item.value}</p>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="overview">
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          {['overview', 'tasks', 'milestones', 'updates', 'documents', 'portal', 'activity'].map((tab) => (
            <TabsTrigger key={tab} value={tab} className="capitalize">{tab}</TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview" className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Project details</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Progress value={percent(project.progress)} />
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div><p className="text-muted-foreground">Manager</p><p className="font-medium">{displayName(project.manager ?? project.managerId)}</p></div>
                <div><p className="text-muted-foreground">Status</p><p className="font-medium">{project.status ?? '—'}</p></div>
                <div><p className="text-muted-foreground">Priority</p><p className="font-medium">{project.priority ?? '—'}</p></div>
                <div><p className="text-muted-foreground">Client</p><p className="font-medium">{displayName(project.client ?? project.clientId)}</p></div>
              </div>
              <p className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">{String(project.description ?? 'No description provided.')}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Quick summary</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-3 gap-3 text-center">
              {[
                { label: 'Tasks', value: taskList.length },
                { label: 'Milestones', value: milestoneList.length },
                { label: 'Updates', value: updateList.length },
              ].map((item) => (
                <div key={item.label} className="rounded-lg border p-4">
                  <p className="text-xl font-semibold tabular-nums">{item.value}</p>
                  <p className="text-[11px] text-muted-foreground">{item.label}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="tasks">
          <Card><CardContent className="p-0">{taskList.length === 0 ? <EmptyState title="No tasks yet" /> : (
            <Table><TableHeader><TableRow><TableHead>Task</TableHead><TableHead>Status</TableHead><TableHead>Priority</TableHead><TableHead>Due</TableHead></TableRow></TableHeader>
              <TableBody>{taskList.map((task) => (
                <TableRow key={String(task.id)}>
                  <TableCell className="text-xs font-medium">{task.title}</TableCell>
                  <TableCell><StatusBadge value={task.status ?? ''} /></TableCell>
                  <TableCell><StatusBadge value={task.priority ?? ''} dot={false} /></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{formatDate(task.dueDate)}</TableCell>
                </TableRow>
              ))}</TableBody></Table>
          )}</CardContent></Card>
        </TabsContent>

        <TabsContent value="milestones">
          <Card><CardContent className="p-0">{milestoneList.length === 0 ? <EmptyState title="No milestones yet" description="Milestones are created automatically when the project status changes." /> : (
            <Table><TableHeader><TableRow><TableHead>Milestone</TableHead><TableHead>Status</TableHead><TableHead>Due</TableHead><TableHead>Approved</TableHead></TableRow></TableHeader>
              <TableBody>{milestoneList.map((milestone) => (
                <TableRow key={String(milestone.id)}>
                  <TableCell className="text-xs font-medium">
                    <p>{milestone.name ?? milestone.title}</p>
                    {milestone.description && <p className="mt-0.5 text-[11px] font-normal text-muted-foreground">{String(milestone.description)}</p>}
                  </TableCell>
                  <TableCell><StatusBadge value={milestone.status ?? ''} /></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{formatDate(milestone.dueDate)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{formatDate(milestone.approvedAt)}</TableCell>
                </TableRow>
              ))}</TableBody></Table>
          )}</CardContent></Card>
        </TabsContent>

        <TabsContent value="updates" className="grid gap-4 lg:grid-cols-[360px_1fr]">
          <Card className="h-fit">
            <CardHeader><CardTitle>Post an update</CardTitle><CardDescription>Share progress with your team and optionally the client.</CardDescription></CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5"><Label htmlFor="update-title">Title</Label><Input id="update-title" value={updateTitle} onChange={(event) => setUpdateTitle(event.target.value)} placeholder="e.g. Design approved" /></div>
              <div className="space-y-1.5"><Label htmlFor="update-content">Message</Label><Textarea id="update-content" value={updateContent} onChange={(event) => setUpdateContent(event.target.value)} placeholder="What changed?" /></div>
              <div className="space-y-1.5"><Label htmlFor="update-progress">Progress %</Label><Input id="update-progress" type="number" min={0} max={100} value={updateProgress} onChange={(event) => setUpdateProgress(event.target.value)} /></div>
              <div className="flex items-center justify-between rounded-lg border px-3 py-2">
                <Label htmlFor="update-visible">Visible to client</Label>
                <Switch id="update-visible" checked={updateVisible} onCheckedChange={setUpdateVisible} />
              </div>
              <Button className="w-full" disabled={!updateTitle.trim() || postUpdate.isPending} onClick={() => postUpdate.mutate({ title: updateTitle, content: updateContent, progress: updateProgress ? Number(updateProgress) : undefined, visibleToClient: updateVisible })}>
                <Send className="mr-1.5 h-3.5 w-3.5" /> Post update
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Update history</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {updateList.length === 0 ? <EmptyState title="No updates posted" /> : updateList.map((update, index) => (
                <div key={String(update.id ?? index)} className="rounded-lg border p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div><p className="text-xs font-semibold">{update.title ?? 'Update'}</p><p className="mt-1 whitespace-pre-line text-xs text-muted-foreground">{String(update.content ?? update.message ?? '')}</p></div>
                    {update.visibleToClient && <Badge variant="secondary" className="shrink-0">Client visible</Badge>}
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>{formatRelative(update.createdAt)}</span>
                    {update.progress !== undefined && <span>{percent(update.progress)}% complete</span>}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documents">
          <Card><CardContent className="p-0">{documentList.length === 0 ? <EmptyState title="No documents" /> : (
            <Table><TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Category</TableHead><TableHead>Visibility</TableHead><TableHead>Uploaded</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>{documentList.map((document) => (
                <TableRow key={String(document.id)}>
                  <TableCell className="text-xs font-medium">{document.name}</TableCell>
                  <TableCell className="text-xs">{document.category ?? '—'}</TableCell>
                  <TableCell><Badge variant="outline">{document.visibility ?? 'Internal'}</Badge></TableCell>
                  <TableCell className="text-xs text-muted-foreground">{formatDate(document.createdAt)}</TableCell>
                  <TableCell><Button size="icon-sm" variant="ghost" onClick={() => void api.getBlob(`/documents/${document.id}/download`).then((blob) => downloadFile(blob, document.fileName ?? document.name)).catch((error) => toast.error(getErrorMessage(error)))}><FileText className="h-3.5 w-3.5" /></Button></TableCell>
                </TableRow>
              ))}</TableBody></Table>
          )}</CardContent></Card>
        </TabsContent>

        <TabsContent value="portal">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Globe2 className="h-4 w-4" /> Client portal access</CardTitle>
                <CardDescription>Share a secure, token-based view of this project with your client.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!portal ? (
                  <div className="rounded-lg border border-dashed p-6 text-center">
                    <ShieldCheck className="mx-auto h-6 w-6 text-muted-foreground" />
                    <p className="mt-2 text-sm font-medium">No portal access yet</p>
                    <p className="mt-1 text-xs text-muted-foreground">Generate a unique link to give this client secure access.</p>
                    <Button size="sm" className="mt-4" disabled={createPortal.isPending} onClick={() => createPortal.mutate()}>
                      <Globe2 className="mr-1.5 h-3.5 w-3.5" /> Generate portal link
                    </Button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between rounded-lg border p-3">
                      <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${portal.enabled || portal.isActive ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        <span className="text-xs font-medium">Portal {portal.enabled || portal.isActive ? 'enabled' : 'disabled'}</span>
                      </div>
                      <Switch
                        checked={Boolean(portal.enabled ?? portal.isActive)}
                        onCheckedChange={(checked) => updatePortal.mutate({ enabled: checked, isActive: checked })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Portal URL</Label>
                      <div className="flex gap-2">
                        <Input readOnly value={portalUrl} />
                        <Button size="icon" variant="outline" onClick={() => { void navigator.clipboard.writeText(portalUrl); toast.success('Link copied') }}><Copy className="h-4 w-4" /></Button>
                        <Button size="icon" variant="outline" asChild><a href={portalUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /></a></Button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label>Access token</Label>
                      <div className="flex gap-2">
                        <Input readOnly value={portal.token ?? ''} />
                        <Button size="icon" variant="outline" onClick={() => { void navigator.clipboard.writeText(String(portal.token ?? '')); toast.success('Token copied') }}><Clipboard className="h-4 w-4" /></Button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="portal-expiry">Expiry date (optional)</Label>
                      <div className="flex gap-2">
                        <Input id="portal-expiry" type="date" value={expiry || String(portal.expiresAt ?? '').slice(0, 10)} onChange={(event) => setExpiry(event.target.value)} />
                        <Button variant="outline" size="sm" onClick={() => updatePortal.mutate({ expiresAt: expiry || null })}><Check className="h-3.5 w-3.5" /> Save</Button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 border-t pt-4">
                      <Button size="sm" variant="outline" disabled={regeneratePortal.isPending} onClick={() => regeneratePortal.mutate()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Regenerate token</Button>
                      <Button size="sm" variant="destructive" onClick={() => setRevokeOpen(true)}><Trash2 className="mr-1.5 h-3.5 w-3.5" /> Revoke access</Button>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Visible sections</CardTitle><CardDescription>Control what the client can see in the portal.</CardDescription></CardHeader>
              <CardContent className="space-y-1">
                {PORTAL_SECTIONS.map((section) => {
                  const enabled = portal?.sections?.[section] ?? true
                  return (
                    <div key={section} className="flex items-center justify-between rounded-lg px-2 py-2 hover:bg-muted/50">
                      <Label className="capitalize">{section}</Label>
                      <Switch checked={Boolean(enabled)} disabled={!portal || updatePortal.isPending} onCheckedChange={(value) => toggleSection(section, value)} />
                    </div>
                  )
                })}
                {!portal && <p className="pt-3 text-xs text-muted-foreground">Generate portal access to configure sections.</p>}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="activity">
          <Card><CardContent className="space-y-3 p-5">
            {activityList.length === 0 ? <EmptyState title="No activity yet" /> : activityList.map((activity, index) => (
              <div key={String(activity.id ?? index)} className="flex gap-3 border-b pb-3 last:border-0">
                <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                <div><p className="text-xs font-medium">{String(activity.title ?? activity.action ?? activity.type ?? 'Activity')}</p><p className="text-[11px] text-muted-foreground">{String(activity.description ?? '')} · {formatRelative(activity.createdAt)}</p></div>
              </div>
            ))}
          </CardContent></Card>
        </TabsContent>
      </Tabs>

      <ConfirmationDialog
        open={revokeOpen}
        onOpenChange={setRevokeOpen}
        title="Revoke portal access?"
        description="The client will immediately lose access using the existing link."
        confirmLabel="Revoke access"
        destructive
        loading={revokePortal.isPending}
        onConfirm={() => revokePortal.mutate()}
      />
    </div>
  )
}
