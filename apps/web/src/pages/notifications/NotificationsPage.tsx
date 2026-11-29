import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { BellRing, CheckCheck, MailCheck, MailX, RotateCcw, Settings2, Trash2 } from 'lucide-react'
import type { DataRecord, Notification, NotificationCategory, NotificationPriority } from '@/types'
import { NOTIFICATION_CATEGORIES, NOTIFICATION_PRIORITIES } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { cn, formatRelative } from '@/lib/utils'
import { useDelete, useList } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { ActionMenu } from '@/components/shared/action-menu'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ErrorState } from '@/components/shared/empty-state'

const ENTITY_ROUTES: Record<string, string> = {
  Lead: 'leads', Client: 'clients', Project: 'projects', Milestone: 'milestones',
  FollowUp: 'followups', Task: 'tasks', Invoice: 'invoices', Payment: 'payments',
  Expense: 'expenses', Document: 'documents', ChangeRequest: 'change-requests',
  TimeLog: 'time-logs', Quotation: 'quotations',
}

const PRIORITY_VARIANT: Record<NotificationPriority, 'default' | 'secondary' | 'outline' | 'destructive'> = {
  Low: 'outline', Normal: 'secondary', High: 'default', Urgent: 'destructive',
}

export function NotificationsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'all' | 'unread'>('all')
  const [category, setCategory] = useState<'all' | NotificationCategory>('all')
  const [priority, setPriority] = useState<'all' | NotificationPriority>('all')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [deleteTarget, setDeleteTarget] = useState<Notification | null>(null)
  const [markingAll, setMarkingAll] = useState(false)
  const debounced = useDebounce(search)

  const list = useList<Notification & { unread?: number }>('notifications', {
    page, limit, search: debounced, sort, order,
    unread: tab === 'unread',
    category: category === 'all' ? undefined : category,
    priority: priority === 'all' ? undefined : priority,
  }, { refetchInterval: 60_000 })
  const count = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => api.get<{ unread: number }>('/notifications/unread-count'),
    refetchInterval: 60_000,
  })
  const remove = useDelete<DataRecord>('notifications')

  const items = list.data?.data ?? []
  const unread = count.data?.unread ?? 0

  const refresh = () => {
    void list.refetch()
    void count.refetch()
    void queryClient.invalidateQueries({ queryKey: ['notifications'] })
  }

  const setRead = async (item: Notification, read: boolean) => {
    try {
      await api.post(`/notifications/${item.id}/${read ? 'read' : 'unread'}`)
      toast.success(read ? 'Marked as read' : 'Marked as unread')
      refresh()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const markAll = async () => {
    setMarkingAll(true)
    try {
      await api.post('/notifications/read-all')
      toast.success('All notifications marked as read')
      refresh()
    } catch (error) {
      toast.error(getErrorMessage(error))
    } finally {
      setMarkingAll(false)
    }
  }

  const openNotification = (item: Notification) => {
    if (item.link) {
      navigate(item.link)
      return
    }
    const route = item.entity ? ENTITY_ROUTES[item.entity] : undefined
    if (route && item.entityId) navigate(`/app/${route}/${item.entityId}`)
    else navigate('/app/notifications')
    if (!item.read && !item.isRead) void setRead(item, true)
  }

  const columns: DataTableColumn<Notification>[] = [
    {
      key: 'title', header: 'Notification', sortable: true,
      render: (item) => {
        const isUnread = !item.read && !item.isRead
        return (
          <div className="flex items-start gap-3">
            <div className={cn('mt-1 h-2 w-2 shrink-0 rounded-full', isUnread ? 'bg-primary' : 'bg-muted-foreground/30')} />
            <div className="min-w-0">
              <p className={cn('truncate text-xs', isUnread ? 'font-semibold' : 'font-medium')}>{item.title}</p>
              <p className="line-clamp-2 text-[11px] text-muted-foreground">{item.message ?? ''}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {item.category && <Badge variant="outline" className="h-4 px-1.5 text-[9px]">{item.category}</Badge>}
                {item.emailSent === false && <span title={item.emailError ?? 'Email not delivered'}><MailX className="h-3 w-3 text-amber-500" /></span>}
                {item.emailSent === true && <MailCheck className="h-3 w-3 text-emerald-500" />}
              </div>
            </div>
          </div>
        )
      },
    },
    { key: 'type', header: 'Type', sortable: true, render: (item) => <Badge variant="outline">{item.type ?? 'General'}</Badge> },
    {
      key: 'priority', header: 'Priority', sortable: true,
      render: (item) => <Badge variant={PRIORITY_VARIANT[item.priority ?? 'Normal']}>{item.priority ?? 'Normal'}</Badge>,
    },
    { key: 'createdAt', header: 'Received', sortable: true, render: (item) => <span className="text-xs text-muted-foreground">{formatRelative(item.createdAt)}</span> },
    {
      key: 'actions', header: '', className: 'w-40',
      render: (item) => {
        const isUnread = !item.read && !item.isRead
        return (
          <div className="flex items-center gap-1" onClick={(event) => event.stopPropagation()}>
            {isUnread ? (
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void setRead(item, true)}>
                <CheckCheck className="mr-1 h-3.5 w-3.5" />Read
              </Button>
            ) : (
              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => void setRead(item, false)}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" />Unread
              </Button>
            )}
            <ActionMenu actions={[{ label: 'Delete', destructive: true, icon: <Trash2 className="h-3.5 w-3.5" />, onClick: () => setDeleteTarget(item) }]} />
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Center"
        description="Review in-app alerts, delivery status, and module activity."
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => navigate('/app/settings')}>
              <Settings2 className="h-4 w-4" /> Preferences
            </Button>
            <Button size="sm" variant="outline" disabled={markingAll || unread === 0} onClick={() => void markAll()}>
              <CheckCheck className="h-4 w-4" /> Mark all as read
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={tab} onValueChange={(value) => { setTab(value as 'all' | 'unread'); setPage(1) }}>
          <TabsList><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="unread">Unread {unread > 0 && `(${unread})`}</TabsTrigger></TabsList>
        </Tabs>
        <select
          className="h-8 rounded-md border bg-background px-2 text-xs"
          value={category}
          onChange={(event) => { setCategory(event.target.value as 'all' | NotificationCategory); setPage(1) }}
        >
          <option value="all">All categories</option>
          {NOTIFICATION_CATEGORIES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select
          className="h-8 rounded-md border bg-background px-2 text-xs"
          value={priority}
          onChange={(event) => { setPriority(event.target.value as 'all' | NotificationPriority); setPage(1) }}
        >
          <option value="all">All priorities</option>
          {NOTIFICATION_PRIORITIES.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        {unread > 0 && <Badge variant="secondary" className="gap-1.5"><BellRing className="h-3 w-3" /> {unread} unread</Badge>}
      </div>

      {list.isError ? (
        <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card>
      ) : (
        <DataTable
          columns={columns}
          data={items}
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
          searchPlaceholder="Search notifications…"
          emptyTitle="No notifications"
          onRowClick={(item) => openNotification(item)}
        />
      )}

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete notification?"
        destructive
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Notification deleted')
            setDeleteTarget(null)
            refresh()
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />
    </div>
  )
}
