import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Check, Pencil, Plus, ShieldCheck, Trash2, UserCheck, UserX } from 'lucide-react'
import { PERMISSIONS } from '@/types'
import type { DataRecord, TeamMember } from '@/types'
import { getErrorMessage } from '@/lib/api'
import { formatDate, initials } from '@/lib/utils'
import { useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { useDebounce } from '@/hooks/useDebounce'
import { usePermissions } from '@/hooks/usePermissions'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { EntityDialog, type FieldDef } from '@/components/shared/entity-dialog'
import { entityToForm } from '@/components/shared/form-utils'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { ActionMenu } from '@/components/shared/action-menu'
import { StatusBadge } from '@/components/shared/status-badge'
import { ErrorState } from '@/components/shared/empty-state'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'

const MODULE_ORDER = [
  'leads', 'clients', 'followups', 'activities', 'projects', 'tasks', 'milestones', 'timeLogs',
  'changeRequests', 'updates', 'quotations', 'payments', 'invoices', 'expenses', 'documents',
  'notifications', 'reports', 'team', 'settings', 'security', 'integrations', 'automation',
  'workspaces', 'billing', 'portal',
] as const

const MODULE_LABELS: Record<string, string> = {
  leads: 'Leads & Enquiry',
  clients: 'Clients',
  followups: 'Follow-ups',
  activities: 'Activities',
  projects: 'Projects',
  tasks: 'Tasks',
  milestones: 'Milestones',
  timeLogs: 'Time Logs',
  changeRequests: 'Change Requests',
  updates: 'Updates',
  quotations: 'Quotations',
  payments: 'Payments',
  invoices: 'Invoices',
  expenses: 'Expenses',
  documents: 'Documents',
  notifications: 'Notifications',
  reports: 'Reports',
  team: 'Team',
  settings: 'Settings',
  security: 'Security',
  integrations: 'Integrations',
  automation: 'Automation',
  workspaces: 'Workspaces',
  billing: 'Billing',
  portal: 'Client Portal',
}

const ACTION_LABELS: Record<string, string> = { read: 'Visible', write: 'Create / Edit', delete: 'Delete' }

const PERMISSION_GROUPS = (() => {
  const byModule = new Map<string, string[]>()
  for (const permission of PERMISSIONS) {
    const [module] = permission.split('.')
    if (!byModule.has(module)) byModule.set(module, [])
    byModule.get(module)!.push(permission)
  }
  const ordered = [...byModule.keys()].sort((a, b) => {
    const ai = MODULE_ORDER.indexOf(a as (typeof MODULE_ORDER)[number])
    const bi = MODULE_ORDER.indexOf(b as (typeof MODULE_ORDER)[number])
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
  })
  return ordered.map((module) => ({
    module,
    label: MODULE_LABELS[module] ?? module,
    permissions: byModule.get(module) ?? [],
  }))
})()

export function TeamPage() {
  const { isSuperAdmin, can } = usePermissions()
  const canManage = can('team.write')

  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('createdAt')
  const [order, setOrder] = useState<'asc' | 'desc'>('desc')
  const [editing, setEditing] = useState<TeamMember | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<TeamMember | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const debounced = useDebounce(search)

  const list = useList<TeamMember>('team', { page, limit, search: debounced, sort, order })
  const create = useCreate<DataRecord>('team')
  const update = useUpdate<DataRecord>('team')
  const remove = useDelete<DataRecord>('team')

  const members = list.data?.data ?? []
  const selected = members.find((member) => String(member.id) === selectedId) ?? members[0] ?? null
  const selectedPermissions = useMemo(() => new Set(selected?.permissions ?? []), [selected?.permissions])
  const canManageSelected = canManage && (isSuperAdmin || selected?.role !== 'Super Admin')
  const isSelectedSuperAdmin = selected?.role === 'Super Admin'

  const fields: FieldDef[] = [
    { name: 'name', label: 'Full name', required: true },
    { name: 'email', label: 'Email', type: 'email', required: true },
    {
      name: 'role',
      label: 'Role',
      type: 'select',
      options: isSuperAdmin ? ['Super Admin', 'Team Member'] : ['Team Member'],
      disabled: Boolean(editing && editing.role === 'Super Admin' && !isSuperAdmin),
    },
    {
      name: 'isActive',
      label: 'Active (can sign in)',
      type: 'boolean',
      helper: 'Turn off to disable access without removing the member.',
    },
    {
      name: 'password',
      label: editing ? 'New password (leave blank to keep current)' : 'Temporary password',
      type: 'password',
      required: !editing,
      helper: 'Minimum 8 characters.',
    },
  ]

  const savePermissions = (next: string[]) => {
    if (!selected || !canManageSelected || isSelectedSuperAdmin) return
    update.mutate(
      { id: String(selected.id), permissions: Array.from(new Set(next)) },
      {
        onSuccess: () => toast.success('Permissions updated'),
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    )
  }

  const togglePermission = (permission: string, enabled: boolean) => {
    if (!selected) return
    const next = enabled
      ? [...selectedPermissions, permission]
      : [...selectedPermissions].filter((item) => item !== permission)
    savePermissions(next)
  }

  const setGroupVisible = (permissions: string[], enabled: boolean) => {
    if (!selected) return
    const readPerms = permissions.filter((permission) => permission.endsWith('.read'))
    const targets = readPerms.length ? readPerms : permissions
    let next = [...selectedPermissions]
    for (const permission of targets) {
      next = enabled ? [...next, permission] : next.filter((item) => item !== permission)
    }
    if (!enabled) {
      next = next.filter((item) => !permissions.includes(item))
    }
    savePermissions(next)
  }

  const columns: DataTableColumn<TeamMember>[] = [
    {
      key: 'name',
      header: 'Member',
      sortable: true,
      render: (member) => (
        <div className="flex items-center gap-3">
          <Avatar className="h-8 w-8"><AvatarFallback>{initials(member.name)}</AvatarFallback></Avatar>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold">{member.name}</p>
            <p className="truncate text-[11px] text-muted-foreground">{member.email}</p>
          </div>
        </div>
      ),
    },
    { key: 'role', header: 'Role', sortable: true, render: (member) => <Badge variant="outline">{member.role ?? 'Team Member'}</Badge> },
    { key: 'status', header: 'Status', render: (member) => <StatusBadge value={member.isActive === false ? 'Inactive' : 'Active'} /> },
    {
      key: 'permissions',
      header: 'Access',
      render: (member) =>
        member.role === 'Super Admin'
          ? <span className="text-xs font-medium text-emerald-600">Full access</span>
          : <span className="text-xs text-muted-foreground">{member.permissions?.length ?? 0} permissions</span>,
    },
    { key: 'createdAt', header: 'Joined', sortable: true, render: (member) => <span className="text-xs text-muted-foreground">{formatDate(member.createdAt)}</span> },
    {
      key: 'actions',
      header: '',
      className: 'w-12',
      render: (member) => {
        const manageable = canManage && (isSuperAdmin || member.role !== 'Super Admin')
        return (
          <ActionMenu
            actions={[
              {
                label: 'Edit member & status',
                icon: <Pencil className="h-3.5 w-3.5" />,
                onClick: () => { setEditing(member); setDialogOpen(true) },
                disabled: !manageable,
              },
              {
                label: 'Manage permissions',
                icon: <ShieldCheck className="h-3.5 w-3.5" />,
                onClick: () => setSelectedId(String(member.id)),
              },
              {
                label: member.isActive === false ? 'Activate' : 'Deactivate',
                icon: member.isActive === false ? <UserCheck className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />,
                onClick: () =>
                  update.mutate(
                    { id: String(member.id), isActive: member.isActive === false },
                    {
                      onSuccess: () => toast.success(member.isActive === false ? 'Member activated' : 'Member deactivated'),
                      onError: (error) => toast.error(getErrorMessage(error)),
                    },
                  ),
                disabled: !manageable,
              },
              {
                label: 'Remove',
                destructive: true,
                icon: <Trash2 className="h-3.5 w-3.5" />,
                onClick: () => setDeleteTarget(member),
                disabled: !manageable,
              },
            ]}
          />
        )
      },
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Team"
        description="Manage members, status, and control which modules each member can see and use."
        actions={canManage ? <Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true) }}><Plus className="h-4 w-4" /> Add member</Button> : null}
      />

      {list.isError ? (
        <Card><ErrorState message={getErrorMessage(list.error)} onRetry={() => void list.refetch()} /></Card>
      ) : (
        <DataTable
          columns={columns}
          data={members}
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
          onRowClick={(member) => setSelectedId(String(member.id))}
          searchPlaceholder="Search team members..."
          emptyTitle="No team members yet"
          emptyDescription="Add a team member to give them access and choose what they can see."
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> Access & visibility</CardTitle>
          <CardDescription>
            {selected
              ? `Control what ${selected.name} can see and do. "Visible" controls module access (e.g. Projects, Tasks).`
              : 'Select a team member to manage their permissions.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!selected ? (
            <p className="py-8 text-center text-xs text-muted-foreground">No member selected.</p>
          ) : isSelectedSuperAdmin ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
              Super Admins have full access to all modules and settings.
            </div>
          ) : (
            <div className="space-y-4">
              {!canManageSelected && (
                <p className="text-xs text-muted-foreground">You can view permissions, but only authorized admins can change them.</p>
              )}
              <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
                {PERMISSION_GROUPS.map((group) => {
                  const readPerms = group.permissions.filter((permission) => permission.endsWith('.read'))
                  const visibleTargets = readPerms.length ? readPerms : group.permissions
                  const allVisible = visibleTargets.every((permission) => selectedPermissions.has(permission))
                  return (
                    <div key={group.module} className="rounded-lg border p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-sm font-medium">{group.label}</p>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                          <Checkbox
                            checked={allVisible}
                            disabled={update.isPending || !canManageSelected}
                            onCheckedChange={(checked) => setGroupVisible(group.permissions, checked === true)}
                          />
                          Visible
                        </label>
                      </div>
                      <div className="space-y-1.5">
                        {group.permissions.map((permission) => {
                          const action = permission.split('.')[1] ?? permission
                          return (
                            <label key={permission} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 hover:bg-accent/50">
                              <Checkbox
                                checked={selectedPermissions.has(permission)}
                                disabled={update.isPending || !canManageSelected}
                                onCheckedChange={(checked) => togglePermission(permission, checked === true)}
                              />
                              <span className="text-xs">{ACTION_LABELS[action] ?? action}</span>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <EntityDialog
        open={dialogOpen}
        onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditing(null) }}
        title={editing ? 'Edit team member' : 'Add team member'}
        description={editing ? 'Update member details, status, or password.' : 'Create a member account and set their role. You can adjust module visibility after creating them.'}
        fields={fields}
        initial={editing ? entityToForm({ ...editing, isActive: editing.isActive !== false }) : { role: 'Team Member', isActive: true }}
        submitLabel={editing ? 'Save changes' : 'Add member'}
        onSubmit={async (values) => {
          try {
            const payload = { ...values }
            if (!payload.password) delete payload.password
            if (editing?.id) await update.mutateAsync({ id: String(editing.id), ...payload })
            else await create.mutateAsync(payload)
            toast.success(editing ? 'Member updated' : 'Member added')
            setDialogOpen(false)
            setEditing(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
        loading={create.isPending || update.isPending}
      />

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Remove team member?"
        description="This will deactivate and remove the member from the team list. They will no longer be able to sign in."
        destructive
        confirmLabel="Remove"
        loading={remove.isPending}
        onConfirm={async () => {
          if (!deleteTarget) return
          try {
            await remove.mutateAsync(String(deleteTarget.id))
            toast.success('Member removed')
            setDeleteTarget(null)
            if (String(deleteTarget.id) === selectedId) setSelectedId(null)
          } catch (error) {
            toast.error(getErrorMessage(error))
          }
        }}
      />

      {canManage && selected && canManageSelected && !isSelectedSuperAdmin && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Check className="h-3.5 w-3.5" /> Changes to status and permissions are saved immediately.
        </div>
      )}
    </div>
  )
}
