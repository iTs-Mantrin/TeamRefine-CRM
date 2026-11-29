import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Archive, Copy, FolderPlus, Plus, Trash2 } from 'lucide-react'
import { PROJECT_PRIORITIES, PROJECT_STATUSES, PROJECT_TYPES } from '@/types'
import type { DataRecord, Project } from '@/types'
import { useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { getErrorMessage } from '@/lib/api'
import { asArray, displayName, formatCurrency, formatDate, percent, recordId } from '@/lib/utils'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { entityToForm } from '@/components/shared/form-utils'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { FilterSelect } from '@/components/shared/filter-select'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { ErrorState } from '@/components/shared/empty-state'
import { Progress } from '@/components/ui/progress'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

const fields: FieldDef[] = [
  { name: 'name', label: 'Project name', required: true },
  { name: 'client', label: 'Client', type: 'entity', entityEndpoint: '/clients', entityLabelKey: 'name', placeholder: 'Search clients by name', required: true },
  { name: 'type', label: 'Type', type: 'select', options: PROJECT_TYPES },
  { name: 'status', label: 'Status', type: 'select', options: PROJECT_STATUSES },
  { name: 'priority', label: 'Priority', type: 'select', options: PROJECT_PRIORITIES },
  { name: 'startDate', label: 'Start date', type: 'date' },
  { name: 'dueDate', label: 'Due date', type: 'date' },
  { name: 'budget', label: 'Budget', type: 'number', step: '1000' },
  { name: 'manager', label: 'Manager', type: 'entity', entityEndpoint: '/team', entityLabelKey: 'name', placeholder: 'Search team members' },
  { name: 'description', label: 'Description', type: 'textarea' },
  { name: 'team', label: 'Team member IDs (comma separated)', type: 'tags' },
]

export function ProjectsPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
  const [priority, setPriority] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null)
  const [statusTarget, setStatusTarget] = useState<{ project: Project; status: string } | null>(null)
  const debounced = useDebounce(search)

  const list = useList<Project>('projects', {
    page, limit, search: debounced, sort, order,
    ...(status ? { status } : {}),
    ...(type ? { type } : {}),
    ...(priority ? { priority } : {}),
  })
  const create = useCreate<DataRecord>('projects')
  const update = useUpdate<DataRecord>('projects')
  const remove = useDelete<DataRecord>('projects')

  const save = async (values: DataRecord) => {
    try {
      if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
      else await create.mutateAsync(values)
      toast.success(editing ? 'Project updated' : 'Project created')
      setDialogOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const duplicate = async (project: Project) => {
    try {
      await create.mutateAsync({ ...project, id: undefined, name: `${project.name} (Copy)`, status: 'Inquiry' })
      toast.success('Project duplicated')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<Project>[] = [
    {
      key: 'name', header: 'Project', sortable: true,
      render: (project) => (
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold">{project.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{displayName(project.client ?? project.clientId)}</p>
        </div>
      ),
    },
    { key: 'type', header: 'Type', sortable: true, render: (project) => <span className="text-xs">{project.type ?? '—'}</span> },
    {
      key: 'status', header: 'Status', sortable: true,
      render: (project) => (
        <div onClick={(event) => event.stopPropagation()}>
          <Select
            value={project.status ?? undefined}
            onValueChange={(value) => { if (value !== project.status) setStatusTarget({ project, status: value }) }}
          >
            <SelectTrigger className="h-7 w-[150px] text-xs"><SelectValue placeholder="Set status" /></SelectTrigger>
            <SelectContent>{PROJECT_STATUSES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      ),
    },
    { key: 'priority', header: 'Priority', sortable: true, render: (project) => <StatusBadge value={project.priority ?? 'Medium'} dot={false} /> },
    {
      key: 'progress', header: 'Progress', sortable: true,
      render: (project) => (
        <div className="flex items-center gap-2">
          <Progress value={percent(project.progress)} className="h-1.5 w-16" />
          <span className="text-[11px] tabular-nums text-muted-foreground">{percent(project.progress)}%</span>
        </div>
      ),
    },
    { key: 'dueDate', header: 'Due', sortable: true, render: (project) => <span className="text-xs text-muted-foreground">{formatDate(project.dueDate ?? project.deadline)}</span> },
    { key: 'budget', header: 'Budget', sortable: true, render: (project) => <span className="text-xs tabular-nums">{project.budget ? formatCurrency(project.budget) : '—'}</span> },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (project) => (
        <ActionMenu
          actions={[
            { label: 'Open project', onClick: () => navigate(`/app/projects/${project.id}`) },
            { label: 'Edit', onClick: () => { setEditing(project as DataRecord); setDialogOpen(true) } },
            { label: 'Duplicate', icon: <Copy className="h-3.5 w-3.5" />, onClick: () => void duplicate(project) },
            { label: 'Archive', icon: <Archive className="h-3.5 w-3.5" />, onClick: () => void update.mutateAsync({ id: String(project.id), archived: true }).then(() => toast.success('Project archived')).catch((error) => toast.error(getErrorMessage(error))) },
            { label: 'Delete', icon: <Trash2 className="h-3.5 w-3.5" />, destructive: true, onClick: () => setDeleteTarget(project) },
          ]}
        />
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        description="Plan, deliver and track every client engagement."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> New project</Button>}
      />

      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label="Status" value={status} options={PROJECT_STATUSES} onChange={(value) => { setStatus(value); setPage(1) }} />
        <FilterSelect label="Type" value={type} options={PROJECT_TYPES} onChange={(value) => { setType(value); setPage(1) }} />
        <FilterSelect label="Priority" value={priority} options={PROJECT_PRIORITIES} onChange={(value) => { setPriority(value); setPage(1) }} />
        {(status || type || priority || search) && <Button variant="ghost" size="sm" onClick={() => { setStatus(''); setType(''); setPriority(''); setSearch(''); setPage(1) }}>Clear filters</Button>}
        <span className="ml-auto hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:flex">
          <FolderPlus className="h-3.5 w-3.5" /> {list.data?.pagination.total ?? 0} projects
        </span>
      </div>

      {list.isError ? (
        <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card>
      ) : (
        <DataTable
          columns={columns}
          data={list.data?.data ?? []}
          pagination={list.data?.pagination}
          loading={list.isLoading}
          page={page} limit={limit}
          search={search}
          onSearch={(value) => { setSearch(value); setPage(1) }}
          onPageChange={setPage}
          onLimitChange={(value) => { setLimit(value); setPage(1) }}
          sort={sort} order={order}
          onSort={(key) => {
            if (sort === key) setOrder(order === 'asc' ? 'desc' : 'asc')
            else { setSort(key); setOrder('asc') }
            setPage(1)
          }}
          onRowClick={(project) => navigate(`/app/projects/${project.id}`)}
          searchPlaceholder="Search projects…"
          emptyTitle="No projects found"
        />
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit project' : 'Create project'}
        fields={editing ? fields.filter((field) => field.name !== 'status') : fields}
        initial={editing ? entityToForm({
          ...editing,
          client: recordId(editing.client ?? editing.clientId),
          manager: recordId(editing.manager ?? editing.managerId),
          team: asArray(editing.assignedTeam ?? editing.team).map(recordId).filter(Boolean),
        }) : { status: 'Inquiry', priority: 'Medium', type: 'Website Development' }}
        onSubmit={save}
        loading={create.isPending || update.isPending}
      />

      <EntityDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => { if (!open) setStatusTarget(null) }}
        title="Change project status"
        description={statusTarget ? `Move "${statusTarget.project.name}" to ${statusTarget.status}.` : undefined}
        fields={[
          { name: 'description', label: 'Short description', type: 'textarea', required: true, placeholder: 'What changed at this stage?' },
        ]}
        onSubmit={async (values) => {
          if (!statusTarget) return
          try {
            await update.mutateAsync({ id: String(statusTarget.project.id), status: statusTarget.status, statusDescription: values.description })
            toast.success('Project status updated')
            setStatusTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
        loading={update.isPending}
        submitLabel="Update status"
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete project?"
        description={deleteTarget ? `${deleteTarget.name} and its related records may be affected.` : ''}
        destructive
        confirmLabel="Delete project"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Project deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
