import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Building2, CalendarClock, Mail, MessageSquare, Phone, Plus, Send } from 'lucide-react'
import { api, getErrorMessage } from '@/lib/api'
import { asArray, displayName, formatCurrency, formatDate, formatDateTime, initials } from '@/lib/utils'
import type { DataRecord, FollowUp, Lead } from '@/types'
import { useOne } from '@/hooks/useCrud'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { EmptyState } from '@/components/shared/empty-state'
import { StatusBadge } from '@/components/shared/status-badge'
import { EntityDialog } from '@/components/shared/entity-dialog'
import { formatRelative } from '@/lib/utils'

export function LeadDetailSheet({
  leadId,
  onClose,
  onEdit,
}: {
  leadId: string | null
  onClose: () => void
  onEdit: (lead: Lead) => void
}) {
  const queryClient = useQueryClient()
  const [note, setNote] = useState('')
  const [followUpOpen, setFollowUpOpen] = useState(false)

  const leadQuery = useOne<Lead>('leads', leadId ?? undefined, { enabled: Boolean(leadId) })
  const activities = useQuery({
    queryKey: ['lead-activities', leadId],
    queryFn: () => api.get<unknown>('/activities', { leadId, limit: 50 }),
    enabled: Boolean(leadId),
  })
  const followUps = useQuery({
    queryKey: ['lead-followups', leadId],
    queryFn: () => api.get<unknown>('/followups', { leadId, limit: 50 }),
    enabled: Boolean(leadId),
  })

  const lead = leadQuery.data
  const activityList = asArray<DataRecord>(activities.data)
  const followUpList = asArray<FollowUp>(followUps.data)

  const saveNote = async () => {
    if (!leadId || !note.trim()) return
    try {
      await api.post(`/leads/${leadId}/notes`, { summary: note.trim(), type: 'Note' })
      setNote('')
      toast.success('Note saved')
      void activities.refetch()
      void queryClient.invalidateQueries({ queryKey: ['lead-activities', leadId] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <Sheet open={Boolean(leadId)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="w-full p-0 sm:max-w-lg">
        <SheetHeader className="border-b p-6 pr-12">
          <div className="flex items-center gap-3">
            <Avatar className="h-11 w-11">
              <AvatarFallback>{initials(lead?.name ?? lead?.company ?? 'L')}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <SheetTitle className="truncate text-base">{lead?.name ?? lead?.company ?? 'Lead details'}</SheetTitle>
              <SheetDescription className="truncate">{lead?.email ?? lead?.phone ?? 'Loading details…'}</SheetDescription>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {lead && <StatusBadge value={lead.status} />}
            {lead?.priority && <StatusBadge value={lead.priority} dot={false} />}
            {lead?.source && <Badge variant="outline">{lead.source}</Badge>}
            {lead?.id && <Button size="sm" variant="outline" className="ml-auto" onClick={() => onEdit(lead)}>Edit</Button>}
          </div>
        </SheetHeader>

        {leadQuery.isLoading ? (
          <div className="space-y-3 p-6">{[1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-12 w-full" />)}</div>
        ) : leadQuery.isError ? (
          <div className="p-6"><EmptyState title="Could not load lead" description={getErrorMessage(leadQuery.error)} /></div>
        ) : lead ? (
          <Tabs defaultValue="overview" className="flex min-h-0 flex-1 flex-col px-6 pb-6">
            <TabsList className="mt-4 w-full justify-start">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
              <TabsTrigger value="followups">Follow-ups</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="scrollbar-thin space-y-5 overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { label: 'Company', value: lead.company, icon: Building2 },
                  { label: 'Email', value: lead.email, icon: Mail },
                  { label: 'Phone', value: lead.phone, icon: Phone },
                  { label: 'Budget', value: lead.budget || lead.value ? formatCurrency(Number(lead.budget ?? lead.value)) : undefined, icon: Send },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg border p-3">
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <item.icon className="h-3 w-3" /> {item.label}
                    </div>
                    <p className="mt-1 truncate text-xs font-medium">{item.value || '—'}</p>
                  </div>
                ))}
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold">Requirements</p>
                <p className="whitespace-pre-line rounded-lg bg-muted/50 p-3 text-xs leading-relaxed text-muted-foreground">
                  {String(lead.requirements ?? lead.notes ?? 'No requirements recorded.')}
                </p>
              </div>

              {Array.isArray(lead.tags) && lead.tags.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold">Tags</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(lead.tags as string[]).map((tag) => <Badge key={tag} variant="secondary">{tag}</Badge>)}
                  </div>
                </div>
              )}

              <div>
                <p className="mb-2 text-xs font-semibold">Created</p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(lead.createdAt)}
                  {lead.createdBy ? ` by ${displayName(lead.createdBy)}` : ''}
                </p>
              </div>

              {asArray<DataRecord>(lead.statusHistory).length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold">Status history</p>
                  <div className="space-y-1">
                    {asArray<DataRecord>(lead.statusHistory).map((item, index) => (
                      <div key={String(item.changedAt ?? index)} className="flex items-center justify-between rounded-lg border px-3 py-2">
                        <StatusBadge value={String(item.status)} />
                        <span className="text-[11px] text-muted-foreground">{formatDateTime(item.changedAt)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </TabsContent>

            <TabsContent value="activity" className="scrollbar-thin space-y-4 overflow-y-auto">
              <div className="space-y-2">
                <p className="text-xs font-semibold">Add a note</p>
                <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Write an update about this lead…" />
                <Button size="sm" onClick={() => void saveNote()} disabled={!note.trim()}>
                  <MessageSquare className="mr-1.5 h-3.5 w-3.5" /> Save note
                </Button>
              </div>
              <div className="space-y-3 border-t pt-4">
                {activityList.length === 0 ? (
                  <EmptyState title="No activity yet" description="Notes and interactions will appear here." />
                ) : (
                  activityList.map((item, index) => {
                    const title = String(item.summary ?? item.title ?? item.type ?? 'Activity')
                    const detail = item.fromStatus && item.toStatus
                      ? `${String(item.fromStatus)} → ${String(item.toStatus)}`
                      : String(item.outcome ?? item.description ?? item.content ?? item.notes ?? '')
                    return (
                      <div key={String(item.id ?? index)} className="flex gap-3">
                        <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium">{title}</p>
                          {detail && <p className="text-[11px] text-muted-foreground">{detail}</p>}
                          <p className="mt-0.5 text-[10px] text-muted-foreground">{formatRelative(item.createdAt ?? item.date)}</p>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </TabsContent>

            <TabsContent value="followups" className="scrollbar-thin overflow-y-auto">
              <div className="mb-4 flex justify-end">
                <Button size="sm" variant="outline" onClick={() => setFollowUpOpen(true)}><Plus className="mr-1.5 h-3.5 w-3.5" /> Schedule</Button>
              </div>
              {followUpList.length === 0 ? (
                <EmptyState title="No follow-ups" description="Schedule a reminder to stay in touch." />
              ) : (
                <div className="space-y-2">
                  {followUpList.map((item, index) => (
                    <div key={String(item.id ?? index)} className="flex items-center gap-3 rounded-lg border p-3">
                      <CalendarClock className="h-4 w-4 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{item.title ?? item.type ?? 'Follow-up'}</p>
                        <p className="text-[11px] text-muted-foreground">{formatDate(item.dueDate ?? item.scheduledAt)}</p>
                      </div>
                      <StatusBadge value={item.status ?? 'Pending'} />
                    </div>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        ) : null}

        <EntityDialog
          open={followUpOpen}
          onOpenChange={setFollowUpOpen}
          title="Schedule follow-up"
          fields={[
            { name: 'type', label: 'Type', type: 'select', options: ['Phone call', 'WhatsApp', 'Email', 'LinkedIn message', 'Meeting', 'Other'] },
            { name: 'dueDate', label: 'Due date', type: 'date', required: true },
            { name: 'notes', label: 'Notes', type: 'textarea' },
          ]}
          initial={{ type: 'Phone call' }}
          onSubmit={async (values) => {
            try {
              await api.post(`/leads/${leadId}/followups`, {
                type: values.type || 'Phone call',
                dueDate: values.dueDate,
                notes: values.notes || undefined,
              })
              toast.success('Follow-up scheduled')
              setFollowUpOpen(false)
              void followUps.refetch()
              void queryClient.invalidateQueries({ queryKey: ['followups'] })
              void leadQuery.refetch()
            } catch (error) {
              toast.error(getErrorMessage(error))
            }
          }}
        />
      </SheetContent>
    </Sheet>
  )
}
