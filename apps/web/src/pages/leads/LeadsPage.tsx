import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ArrowDownToLine, ArrowUpFromLine, Building2, KanbanSquare,
  List, Mail, MessageSquareText, Phone, Plus, Send, Trash2, UserPlus,
} from 'lucide-react'
import {
  LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES,
} from '@/types'
import type { DataRecord, Lead } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { displayName, downloadFile, formatCurrency, formatDate, initials } from '@/lib/utils'
import { useList, useAction, useCreate, useDelete, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { entityToForm } from '@/components/shared/form-utils'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { FilterSelect } from '@/components/shared/filter-select'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { ErrorState } from '@/components/shared/empty-state'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LeadDetailSheet } from '@/pages/leads/LeadDetailSheet'

const fields: FieldDef[] = [
  { name: 'name', label: 'Full name', required: true, placeholder: 'e.g. Aarav Sharma' },
  { name: 'email', label: 'Email', type: 'email', placeholder: 'name@company.com' },
  { name: 'phone', label: 'Phone', placeholder: '+91 98765 43210' },
  { name: 'company', label: 'Company' },
  { name: 'designation', label: 'Designation' },
  { name: 'status', label: 'Status', type: 'select', options: LEAD_STATUSES },
  { name: 'source', label: 'Source', type: 'select', options: LEAD_SOURCES },
  { name: 'priority', label: 'Priority', type: 'select', options: LEAD_PRIORITIES },
  { name: 'budget', label: 'Budget', type: 'number', step: '1000' },
  { name: 'assignedTo', label: 'Assigned to (user id)' },
  { name: 'tags', label: 'Tags (comma separated)', type: 'tags' },
  { name: 'requirements', label: 'Requirements', type: 'textarea' },
  { name: 'notes', label: 'Notes', type: 'textarea' },
]

export function LeadsPage() {
  const navigate = useNavigate()
  const { id: routeId } = useParams()
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement>(null)

  const [view, setView] = useState<'table' | 'pipeline'>('table')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [status, setStatus] = useState('')
  const [source, setSource] = useState('')
  const [priority, setPriority] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null)
  const [detailId, setDetailId] = useState<string | null>(routeId ?? null)
  const [noteTarget, setNoteTarget] = useState<Lead | null>(null)
  const [followUpTarget, setFollowUpTarget] = useState<Lead | null>(null)
  const [convertTarget, setConvertTarget] = useState<Lead | null>(null)
  const [convertType, setConvertType] = useState<'client' | 'project'>('client')

  const debouncedSearch = useDebounce(search)

  useEffect(() => setDetailId(routeId ?? null), [routeId])

  const params = {
    page, limit, search: debouncedSearch, sort, order,
    ...(status ? { status } : {}),
    ...(source ? { source } : {}),
    ...(priority ? { priority } : {}),
  }
  const list = useList<Lead>('leads', params)
  const pipeline = useList<Lead>('leads', { page: 1, limit: 200, sort: 'createdAt', order: 'desc' }, { enabled: view === 'pipeline' })

  const create = useCreate<DataRecord>('leads')
  const update = useUpdate<DataRecord>('leads')
  const remove = useDelete<DataRecord>('leads')
  const createFollowUp = useCreate<DataRecord>('followups')
  const convertClient = useAction<DataRecord>('leads', 'convert')
  const convertProject = useAction<DataRecord>('leads', 'convert-project')

  const leadName = (lead: Lead) => lead.name || lead.company || 'Unnamed lead'

  const saveLead = async (values: DataRecord) => {
    try {
      if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
      else await create.mutateAsync(values)
      toast.success(editing ? 'Lead updated' : 'Lead created')
      setDialogOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const changeStatus = async (id: string, nextStatus: string) => {
    try {
      await update.mutateAsync({ id, status: nextStatus })
      toast.success(`Moved to ${nextStatus}`)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const importCsv = async (file?: File) => {
    if (!file) return
    const formData = new FormData()
    formData.append('file', file)
    try {
      const result = await api.upload<DataRecord>('/leads/import', formData)
      toast.success('Lead import completed', { description: result?.message ? String(result.message) : undefined })
      void queryClient.invalidateQueries({ queryKey: ['leads'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const exportCsv = async () => {
    try {
      const blob = await api.getBlob('/leads/export', params)
      downloadFile(blob, `leads-${new Date().toISOString().slice(0, 10)}.csv`)
      toast.success('Export downloaded')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<Lead>[] = [
    {
      key: 'name',
      header: 'Lead',
      sortable: true,
      render: (lead) => (
        <div className="flex items-center gap-3">
          <Avatar className="h-8 w-8"><AvatarFallback>{initials(leadName(lead))}</AvatarFallback></Avatar>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">{leadName(lead)}</p>
            <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
              {lead.email ? <><Mail className="h-3 w-3" />{lead.email}</> : lead.phone ? <><Phone className="h-3 w-3" />{lead.phone}</> : '—'}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'company',
      header: 'Company',
      sortable: true,
      render: (lead) => (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Building2 className="h-3.5 w-3.5" /> {lead.company || '—'}
        </div>
      ),
    },
    { key: 'source', header: 'Source', sortable: true, render: (lead) => <span className="text-xs">{lead.source || '—'}</span> },
    { key: 'status', header: 'Status', sortable: true, render: (lead) => <StatusBadge value={lead.status} /> },
    { key: 'priority', header: 'Priority', sortable: true, render: (lead) => <StatusBadge value={lead.priority || 'Medium'} dot={false} /> },
    { key: 'budget', header: 'Budget', sortable: true, render: (lead) => <span className="text-xs font-medium tabular-nums">{lead.budget || lead.value ? formatCurrency(Number(lead.budget ?? lead.value)) : '—'}</span> },
    { key: 'createdBy', header: 'Created by', render: (lead) => <span className="text-xs text-muted-foreground">{displayName(lead.createdBy)}</span> },
    { key: 'createdAt', header: 'Created', sortable: true, render: (lead) => <span className="text-xs text-muted-foreground">{formatDate(lead.createdAt)}</span> },
    {
      key: 'actions',
      header: '',
      className: 'w-12',
      render: (lead) => (
        <ActionMenu
          actions={[
            { label: 'View details', onClick: () => setDetailId(String(lead.id)) },
            { label: 'Edit lead', onClick: () => { setEditing(lead as DataRecord); setDialogOpen(true) } },
            { label: 'Add note', icon: <MessageSquareText className="h-3.5 w-3.5" />, onClick: () => setNoteTarget(lead) },
            { label: 'Schedule follow-up', icon: <Send className="h-3.5 w-3.5" />, onClick: () => setFollowUpTarget(lead) },
            { label: 'Convert to client', icon: <UserPlus className="h-3.5 w-3.5" />, onClick: () => { setConvertTarget(lead); setConvertType('client') } },
            { label: 'Convert to project', icon: <UserPlus className="h-3.5 w-3.5" />, onClick: () => { setConvertTarget(lead); setConvertType('project') } },
            { label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, destructive: true, onClick: () => setDeleteTarget(lead) },
          ]}
        />
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leads"
        description="Track, qualify and convert every opportunity."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <ArrowUpFromLine className="h-4 w-4" /> Import
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => void importCsv(event.target.files?.[0])}
            />
            <Button variant="outline" size="sm" onClick={() => void exportCsv()}>
              <ArrowDownToLine className="h-4 w-4" /> Export
            </Button>
            <Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}>
              <Plus className="h-4 w-4" /> Add lead
            </Button>
          </>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={view} onValueChange={(value) => setView(value as 'table' | 'pipeline')}>
          <TabsList>
            <TabsTrigger value="table"><List className="mr-1.5 h-3.5 w-3.5" />Table</TabsTrigger>
            <TabsTrigger value="pipeline"><KanbanSquare className="mr-1.5 h-3.5 w-3.5" />Pipeline</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect label="Status" value={status} options={LEAD_STATUSES} onChange={(value) => { setStatus(value); setPage(1) }} />
          <FilterSelect label="Source" value={source} options={LEAD_SOURCES} onChange={(value) => { setSource(value); setPage(1) }} />
          <FilterSelect label="Priority" value={priority} options={LEAD_PRIORITIES} onChange={(value) => { setPriority(value); setPage(1) }} />
          {(status || source || priority) && (
            <Button variant="ghost" size="sm" onClick={() => { setStatus(''); setSource(''); setPriority(''); setPage(1) }}>Clear filters</Button>
          )}
        </div>
      </div>

      {view === 'table' ? (
        list.isError ? (
          <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card>
        ) : (
          <DataTable
            columns={columns}
            data={list.data?.data ?? []}
            pagination={list.data?.pagination}
            loading={list.isLoading}
            page={page}
            limit={limit}
            search={search}
            onSearch={(value) => { setSearch(value); setPage(1) }}
            onPageChange={setPage}
            onLimitChange={(value) => { setLimit(value); setPage(1) }}
            sort={sort}
            order={order}
            onSort={(key) => {
              if (sort === key) setOrder(order === 'asc' ? 'desc' : 'asc')
              else { setSort(key); setOrder('asc') }
              setPage(1)
            }}
            onRowClick={(lead) => setDetailId(String(lead.id))}
            searchPlaceholder="Search by name, email, company…"
            emptyTitle="No leads found"
            emptyDescription="Adjust your filters or add a new lead to get started."
          />
        )
      ) : (
        <div className="scrollbar-thin -mx-2 flex gap-3 overflow-x-auto px-2 pb-3">
          {LEAD_STATUSES.map((columnStatus) => {
            const items = (pipeline.data?.data ?? []).filter((lead) => (lead.status || 'New') === columnStatus)
            return (
              <div
                key={columnStatus}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  const leadId = event.dataTransfer.getData('text/lead-id')
                  if (leadId) void changeStatus(leadId, columnStatus)
                }}
                className="flex w-[260px] shrink-0 flex-col rounded-xl border bg-muted/30 p-2.5"
              >
                <div className="mb-2 flex items-center justify-between px-1">
                  <StatusBadge value={columnStatus} />
                  <Badge variant="secondary" className="rounded-full px-1.5 py-0 text-[10px]">{items.length}</Badge>
                </div>
                <div className="min-h-[120px] space-y-2">
                  {items.map((lead) => (
                    <div
                      key={String(lead.id)}
                      draggable
                      onDragStart={(event) => event.dataTransfer.setData('text/lead-id', String(lead.id))}
                      onClick={() => setDetailId(String(lead.id))}
                      className="cursor-grab rounded-lg border bg-card p-3 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing"
                    >
                      <p className="truncate text-xs font-semibold">{leadName(lead)}</p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{lead.company || lead.source || '—'}</p>
                      <div className="mt-2 flex items-center justify-between">
                        <StatusBadge value={lead.priority || 'Medium'} dot={false} />
                        <span className="text-[10px] text-muted-foreground">{formatDate(lead.createdAt, 'dd MMM')}</span>
                      </div>
                    </div>
                  ))}
                  {items.length === 0 && <p className="px-2 py-6 text-center text-[11px] text-muted-foreground">Drop leads here</p>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit lead' : 'Add a new lead'}
        description={editing ? 'Update the lead information below.' : 'Capture the details of your new opportunity.'}
        fields={fields}
        initial={editing ? entityToForm(editing) : { status: 'New', source: 'Website', priority: 'Medium' }}
        onSubmit={saveLead}
        loading={create.isPending || update.isPending}
      />

      <EntityDialog
        open={Boolean(noteTarget)}
        onOpenChange={(open) => !open && setNoteTarget(null)}
        title="Add a note"
        description={noteTarget ? `Record a note for ${leadName(noteTarget)}.` : ''}
        fields={[{ name: 'content', label: 'Note', type: 'textarea', required: true, full: true }]}
        submitLabel="Save note"
        onSubmit={async (values) => {
          if (!noteTarget) return
          try {
            await api.post(`/leads/${noteTarget.id}/notes`, values)
            toast.success('Note added')
            setNoteTarget(null)
            void queryClient.invalidateQueries({ queryKey: ['lead-activities', String(noteTarget.id)] })
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <EntityDialog
        open={Boolean(followUpTarget)}
        onOpenChange={(open) => !open && setFollowUpTarget(null)}
        title="Schedule follow-up"
        description={followUpTarget ? `Set a reminder to follow up with ${leadName(followUpTarget)}.` : ''}
        fields={[
          { name: 'title', label: 'Title', required: true, full: true },
          { name: 'type', label: 'Type', type: 'select', options: ['Phone call', 'WhatsApp', 'Email', 'LinkedIn message', 'Meeting', 'Other'] },
          { name: 'dueDate', label: 'Due date', type: 'date', required: true },
          { name: 'notes', label: 'Notes', type: 'textarea' },
        ]}
        initial={{ title: followUpTarget ? `Follow up with ${leadName(followUpTarget)}` : '', type: 'Phone call', status: 'Pending' }}
        submitLabel="Schedule"
        loading={createFollowUp.isPending}
        onSubmit={async (values) => {
          if (!followUpTarget) return
          try {
            await createFollowUp.mutateAsync({ ...values, leadId: String(followUpTarget.id), status: 'Pending' })
            toast.success('Follow-up scheduled')
            setFollowUpTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <EntityDialog
        open={Boolean(convertTarget)}
        onOpenChange={(open) => !open && setConvertTarget(null)}
        title="Convert lead"
        description={convertTarget ? `Convert ${leadName(convertTarget)} into a ${convertType}.` : ''}
        fields={[{ name: 'type', label: 'Convert to', type: 'select', options: ['client', 'project'], required: true }]}
        initial={{ type: convertType }}
        submitLabel="Convert"
        loading={convertClient.isPending || convertProject.isPending}
        onSubmit={async (values) => {
          if (!convertTarget) return
          const type = values.type === 'project' ? 'project' : 'client'
          try {
            if (type === 'project') {
              await convertProject.mutateAsync({ id: String(convertTarget.id), data: {} })
            } else {
              await convertClient.mutateAsync({ id: String(convertTarget.id), data: {} })
            }
            void queryClient.invalidateQueries({ queryKey: ['clients'] })
            void queryClient.invalidateQueries({ queryKey: ['projects'] })
            toast.success(`Converted to ${type}`)
            setConvertTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete lead?"
        description={deleteTarget ? `${leadName(deleteTarget)} will be permanently removed. This cannot be undone.` : ''}
        confirmLabel="Delete lead"
        destructive
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Lead deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      <LeadDetailSheet
        leadId={detailId}
        onClose={() => {
          setDetailId(null)
          if (routeId) navigate('/app/leads', { replace: true })
        }}
        onEdit={(lead) => { setEditing(lead as DataRecord); setDialogOpen(true) }}
      />
    </div>
  )
}
