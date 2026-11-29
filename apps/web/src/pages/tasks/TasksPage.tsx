import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfMonth, startOfWeek } from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, Columns3, List, Plus, Trash2 } from 'lucide-react'
import { TASK_PRIORITIES, TASK_STATUSES } from '@/types'
import type { DataRecord, Task } from '@/types'
import { getErrorMessage } from '@/lib/api'
import { cn, displayName, formatDate, isOverdue } from '@/lib/utils'
import { useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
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
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'

const fields: FieldDef[] = [
  { name: 'title', label: 'Task title', required: true },
  { name: 'projectId', label: 'Project ID', required: true },
  { name: 'assigneeId', label: 'Assignee ID' },
  { name: 'status', label: 'Status', type: 'select', options: TASK_STATUSES },
  { name: 'priority', label: 'Priority', type: 'select', options: TASK_PRIORITIES },
  { name: 'startDate', label: 'Start date', type: 'date' },
  { name: 'dueDate', label: 'Due date', type: 'date' },
  { name: 'estimatedHours', label: 'Estimated hours', type: 'number', step: '0.5' },
  { name: 'description', label: 'Description', type: 'textarea' },
  { name: 'tags', label: 'Tags (comma separated)', type: 'tags' },
]

export function TasksPage() {
  const queryClient = useQueryClient()
  const [view, setView] = useState<'list' | 'board' | 'calendar'>('list')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [priority, setPriority] = useState('')
  const [sort, setSort] = useState('dueDate')
  const [order, setOrder] = useState<'asc' | 'desc'>('asc')
  const [month, setMonth] = useState(new Date())
  const [editing, setEditing] = useState<DataRecord | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null)
  const debounced = useDebounce(search)

  const list = useList<Task>('tasks', {
    page, limit, search: debounced, sort, order,
    ...(status ? { status } : {}),
    ...(priority ? { priority } : {}),
  })
  const all = useList<Task>('tasks', { page: 1, limit: 500, sort: 'dueDate', order: 'asc' }, { enabled: view !== 'list' })
  const create = useCreate<DataRecord>('tasks')
  const update = useUpdate<DataRecord>('tasks')
  const remove = useDelete<DataRecord>('tasks')

  const changeStatus = async (id: string, nextStatus: string) => {
    try {
      await update.mutateAsync({ id, status: nextStatus })
      toast.success('Task status updated')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const save = async (values: DataRecord) => {
    try {
      if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...values })
      else await create.mutateAsync(values)
      toast.success(editing ? 'Task updated' : 'Task created')
      setDialogOpen(false)
      setEditing(null)
      void queryClient.invalidateQueries({ queryKey: ['tasks'] })
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<Task>[] = [
    {
      key: 'title', header: 'Task', sortable: true,
      render: (task) => (
        <div className="min-w-0">
          <p className={cn('truncate text-xs font-semibold', task.status === 'Completed' && 'line-through opacity-60')}>{task.title}</p>
          <p className="truncate text-[11px] text-muted-foreground">{displayName(task.project ?? task.projectId)}</p>
        </div>
      ),
    },
    { key: 'status', header: 'Status', sortable: true, render: (task) => <StatusBadge value={task.status ?? 'To Do'} /> },
    { key: 'priority', header: 'Priority', sortable: true, render: (task) => <StatusBadge value={task.priority ?? 'Medium'} dot={false} /> },
    { key: 'assignee', header: 'Assignee', render: (task) => <span className="text-xs">{displayName(task.assignee ?? task.assigneeId)}</span> },
    {
      key: 'dueDate', header: 'Due', sortable: true,
      render: (task) => (
        <div className="flex items-center gap-1.5">
          <span className={cn('text-xs', isOverdue(task.dueDate ?? undefined) && task.status !== 'Completed' ? 'font-medium text-rose-600 dark:text-rose-400' : 'text-muted-foreground')}>
            {formatDate(task.dueDate)}
          </span>
          {isOverdue(task.dueDate ?? undefined) && task.status !== 'Completed' && <Badge variant="destructive" className="px-1 py-0 text-[9px]">Overdue</Badge>}
        </div>
      ),
    },
    {
      key: 'status-quick', header: 'Quick status',
      render: (task) => (
        <Select value={task.status ?? 'To Do'} onValueChange={(value) => void changeStatus(String(task.id), value)}>
          <SelectTrigger className="h-8 w-[130px] text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>{TASK_STATUSES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
        </Select>
      ),
    },
    {
      key: 'actions', header: '', className: 'w-12',
      render: (task) => (
        <ActionMenu
          actions={[
            { label: 'Edit task', onClick: () => { setEditing(task as DataRecord); setDialogOpen(true) } },
            { label: 'Mark complete', onClick: () => void changeStatus(String(task.id), 'Completed') },
            { label: 'Delete', destructive: true, icon: <Trash2 className="h-3.5 w-3.5" />, onClick: () => setDeleteTarget(task) },
          ]}
        />
      ),
    },
  ]

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  })
  const boardTasks = all.data?.data ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tasks"
        description="Keep delivery moving with clear ownership and deadlines."
        actions={<Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> New task</Button>}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs value={view} onValueChange={(value) => setView(value as 'list' | 'board' | 'calendar')}>
          <TabsList>
            <TabsTrigger value="list"><List className="mr-1.5 h-3.5 w-3.5" />List</TabsTrigger>
            <TabsTrigger value="board"><Columns3 className="mr-1.5 h-3.5 w-3.5" />Board</TabsTrigger>
            <TabsTrigger value="calendar"><CalendarDays className="mr-1.5 h-3.5 w-3.5" />Calendar</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect label="Status" value={status} options={TASK_STATUSES} onChange={(value) => { setStatus(value); setPage(1) }} />
          <FilterSelect label="Priority" value={priority} options={TASK_PRIORITIES} onChange={(value) => { setPriority(value); setPage(1) }} />
          {(status || priority || search) && <Button variant="ghost" size="sm" onClick={() => { setStatus(''); setPriority(''); setSearch(''); setPage(1) }}>Clear filters</Button>}
        </div>
      </div>

      {view === 'list' && (
        list.isError ? <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card> : (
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
            searchPlaceholder="Search tasks…"
            emptyTitle="No tasks found"
          />
        )
      )}

      {view === 'board' && (
        <div className="scrollbar-thin -mx-2 flex gap-3 overflow-x-auto px-2 pb-3">
          {TASK_STATUSES.map((columnStatus) => {
            const items = boardTasks.filter((task) => (task.status ?? 'To Do') === columnStatus)
            return (
              <div
                key={columnStatus}
                className="flex w-[270px] shrink-0 flex-col rounded-xl border bg-muted/30 p-2.5"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  const taskId = event.dataTransfer.getData('text/task-id')
                  if (taskId) void changeStatus(taskId, columnStatus)
                }}
              >
                <div className="mb-2 flex items-center justify-between px-1">
                  <StatusBadge value={columnStatus} />
                  <Badge variant="secondary" className="rounded-full px-1.5 text-[10px]">{items.length}</Badge>
                </div>
                <div className="min-h-[120px] space-y-2">
                  {items.map((task) => (
                    <div
                      key={String(task.id)}
                      draggable
                      onDragStart={(event) => event.dataTransfer.setData('text/task-id', String(task.id))}
                      className="cursor-grab rounded-lg border bg-card p-3 shadow-sm active:cursor-grabbing"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold">{task.title}</p>
                        <StatusBadge value={task.priority ?? 'Medium'} dot={false} />
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">{displayName(task.project ?? task.projectId)}</p>
                      <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>{formatDate(task.dueDate, 'dd MMM')}</span>
                        <button type="button" className="font-medium text-primary hover:underline" onClick={() => { setEditing(task as DataRecord); setDialogOpen(true) }}>Edit</button>
                      </div>
                    </div>
                  ))}
                  {items.length === 0 && <p className="px-2 py-6 text-center text-[11px] text-muted-foreground">Drop tasks here</p>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {view === 'calendar' && (
        <Card className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">{format(month, 'MMMM yyyy')}</h2>
            <div className="flex gap-2">
              <Button variant="outline" size="icon-sm" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
              <Button variant="outline" size="sm" onClick={() => setMonth(new Date())}>Today</Button>
              <Button variant="outline" size="icon-sm" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border bg-border text-xs">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
              <div key={day} className="bg-muted/60 p-2 text-center text-[10px] font-semibold uppercase text-muted-foreground">{day}</div>
            ))}
            {days.map((day) => {
              const dayTasks = boardTasks.filter((task) => task.dueDate ? isSameDay(new Date(String(task.dueDate)), day) : false)
              return (
                <div key={day.toISOString()} className={cn('min-h-[110px] bg-card p-2', !isSameMonth(day, month) && 'opacity-40')}>
                  <p className={cn('mb-1 text-[11px] font-medium', isSameDay(day, new Date()) && 'flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground')}>
                    {format(day, 'd')}
                  </p>
                  <div className="space-y-1">
                    {dayTasks.slice(0, 3).map((task) => (
                      <button
                        key={String(task.id)}
                        type="button"
                        onClick={() => { setEditing(task as DataRecord); setDialogOpen(true) }}
                        className="block w-full truncate rounded bg-primary/10 px-1.5 py-1 text-left text-[10px] text-primary hover:bg-primary/20"
                      >
                        {task.title}
                      </button>
                    ))}
                    {dayTasks.length > 3 && <p className="text-[10px] text-muted-foreground">+{dayTasks.length - 3} more</p>}
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      <EntityDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        title={editing ? 'Edit task' : 'Create task'}
        fields={fields}
        initial={editing ? entityToForm(editing) : { status: 'To Do', priority: 'Medium' }}
        onSubmit={save}
        loading={create.isPending || update.isPending}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete task?"
        description={deleteTarget ? `${deleteTarget.title} will be permanently removed.` : ''}
        destructive
        confirmLabel="Delete task"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Task deleted')
            setDeleteTarget(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
