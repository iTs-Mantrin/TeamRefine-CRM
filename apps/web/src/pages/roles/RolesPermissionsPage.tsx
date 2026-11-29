import { useCallback, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  AlertTriangle, Check, ChevronDown, ChevronRight, Copy, KeyRound, Pencil, Plus,
  RotateCcw, Search, ShieldCheck, ShieldAlert, Trash2, Users,
} from 'lucide-react'
import {
  ACTION_LABELS, DATA_SCOPES, DATA_SCOPE_LABELS, PERMISSIONS,
  PERMISSION_MODULES, ROLE_CATEGORIES, SENSITIVE_PERMISSIONS,
} from '@/types'
import type { TeamMember } from '@/types'
import { api, getErrorMessage } from '@/lib/api'
import { cn, formatDate, initials } from '@/lib/utils'
import { useAuth } from '@/context/AuthContext'
import { usePermissions } from '@/hooks/usePermissions'
import { useDebounce } from '@/hooks/useDebounce'
import { useAction, useCreate, useDelete, useList, useUpdate } from '@/hooks/useCrud'
import { PageHeader } from '@/components/shared/page-header'
import { DataTable, type DataTableColumn } from '@/components/shared/data-table'
import { ActionMenu } from '@/components/shared/action-menu'
import { ConfirmationDialog } from '@/components/shared/confirmation-dialog'
import { ErrorState } from '@/components/shared/empty-state'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'

interface RoleRecord {
  id: string
  roleId?: string
  name: string
  description?: string
  responsibilities?: string
  category?: string
  permissions: string[]
  dataScopes: Record<string, string>
  isSystem?: boolean
  protected?: boolean
  isActive?: boolean
  assignedCount?: number
  createdAt?: string
  updatedAt?: string
}

interface RoleTemplate {
  name: string
  description?: string
  responsibilities?: string
  category?: string
  permissions: string[]
  dataScopes: Record<string, string>
  isSystem?: boolean
  protected?: boolean
}

interface PermissionModuleView {
  key: string
  label: string
  group: string
  actions: readonly string[]
}

interface ModulePermissionView extends PermissionModuleView {
  permissions: string[]
}

interface RoleMatrix {
  modules?: PermissionModuleView[]
  actions?: string[]
  permissions?: string[]
  sensitive?: string[]
  scopes?: string[]
  categories?: string[]
}

interface AssignmentMember {
  id: string
  name?: string
  email?: string
  role?: string
  isActive?: boolean
}

interface RoleForm {
  name: string
  description: string
  responsibilities: string
  category: string
  templateName: string
  permissions: string[]
  dataScopes: Record<string, string>
}

const blankForm = (): RoleForm => ({
  name: '',
  description: '',
  responsibilities: '',
  category: 'Custom',
  templateName: '',
  permissions: [],
  dataScopes: { default: 'own' },
})

const formSignature = (form: RoleForm) => JSON.stringify({
  ...form,
  permissions: [...new Set(form.permissions)].sort(),
  dataScopes: Object.fromEntries(Object.entries(form.dataScopes).sort(([a], [b]) => a.localeCompare(b))),
})

function formFromRole(role: RoleRecord): RoleForm {
  return {
    name: role.name ?? '',
    description: role.description ?? '',
    responsibilities: role.responsibilities ?? '',
    category: role.category ?? 'Custom',
    templateName: '',
    permissions: Array.from(new Set(role.permissions ?? [])),
    dataScopes: { default: 'own', ...(role.dataScopes ?? {}) },
  }
}

function modulePermissions(module: PermissionModuleView): string[] {
  const keys = new Set<string>()
  for (const action of module.actions) {
    keys.add(action === 'view' ? `${module.key}.read` : `${module.key}.${action}`)
    if (action === 'view') keys.add(`${module.key}.view`)
    if (action === 'edit') keys.add(`${module.key}.write`)
  }
  return Array.from(keys).filter((key) => (PERMISSIONS as readonly string[]).includes(key))
}

export function RolesPermissionsPage() {
  const { user } = useAuth()
  const { can } = usePermissions()
  const canManage = canAnyRoles(can)
  const queryClient = useQueryClient()

  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState('name')
  const [order, setOrder] = useState<'asc' | 'desc'>('asc')
  const [category, setCategory] = useState('')
  const [systemFilter, setSystemFilter] = useState('all')
  const debounced = useDebounce(search)

  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<RoleRecord | null>(null)
  const [form, setForm] = useState<RoleForm>(blankForm)
  const [baseline, setBaseline] = useState(() => formSignature(blankForm()))
  const [permissionSearch, setPermissionSearch] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [assignUserId, setAssignUserId] = useState('')
  const [discardOpen, setDiscardOpen] = useState(false)
  const [duplicateTarget, setDuplicateTarget] = useState<RoleRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<RoleRecord | null>(null)

  const invalidateRelated = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['roles'] })
    void queryClient.invalidateQueries({ queryKey: ['team'] })
  }, [queryClient])

  const roles = useList<RoleRecord>('roles', {
    page,
    limit,
    search: debounced,
    sort,
    order,
    category: category || undefined,
    system: systemFilter === 'all' ? undefined : systemFilter === 'system',
  })
  const templates = useQuery<RoleTemplate[]>({
    queryKey: ['roles', 'templates'],
    queryFn: () => api.get<RoleTemplate[]>('/roles/templates'),
  })
  const matrix = useQuery<RoleMatrix>({
    queryKey: ['roles', 'matrix'],
    queryFn: () => api.get<RoleMatrix>('/roles/matrix'),
  })

  const editorRoleId = editorOpen && editing ? editing.id : undefined
  const assignments = useQuery<AssignmentMember[]>({
    queryKey: ['roles', 'assignments', editorRoleId],
    queryFn: () => api.get<AssignmentMember[]>(`/roles/${editorRoleId}/assignments`),
    enabled: Boolean(editorRoleId),
  })
  const team = useList<TeamMember>('team', { limit: 100 }, { enabled: editorOpen })

  const create = useCreate<RoleRecord>('roles', { onSuccess: invalidateRelated })
  const update = useUpdate<RoleRecord>('roles', { onSuccess: invalidateRelated })
  const remove = useDelete<RoleRecord>('roles', { onSuccess: invalidateRelated })
  const duplicate = useAction<RoleRecord>('roles', 'duplicate', 'POST', { onSuccess: invalidateRelated })
  const assign = useAction<Record<string, unknown>>('roles', 'assign', 'POST', { onSuccess: invalidateRelated })

  const rows = roles.data?.data ?? []
  const total = roles.data?.pagination.total ?? rows.length
  const customCount = rows.filter((role) => !role.isSystem).length
  const assignedTotal = rows.reduce((sum, role) => sum + (role.assignedCount ?? 0), 0)

  const modules: readonly PermissionModuleView[] = matrix.data?.modules?.length ? matrix.data.modules : PERMISSION_MODULES
  const moduleViews = useMemo<ModulePermissionView[]>(
    () => modules.map((module) => ({ ...module, permissions: modulePermissions(module) })),
    [modules],
  )
  const sensitive = useMemo(
    () => new Set(matrix.data?.sensitive?.length ? matrix.data.sensitive : Array.from(SENSITIVE_PERMISSIONS)),
    [matrix.data],
  )
  const selectedPermissions = useMemo(() => new Set(form.permissions), [form.permissions])
  const dirty = formSignature(form) !== baseline

  const query = permissionSearch.trim().toLowerCase()
  const visibleModules = useMemo(() => {
    if (!query) return moduleViews
    return moduleViews
      .map((module) => {
        const labelMatch = module.label.toLowerCase().includes(query) || module.key.toLowerCase().includes(query)
        const permissions = labelMatch
          ? module.permissions
          : module.permissions.filter((permission) =>
            permission.toLowerCase().includes(query)
            || (ACTION_LABELS[permission.split('.')[1] ?? ''] ?? '').toLowerCase().includes(query))
        return { ...module, permissions }
      })
      .filter((module) => module.permissions.length > 0)
  }, [moduleViews, query])

  const groupedModules = useMemo(() => {
    const groups = new Map<string, typeof visibleModules>()
    visibleModules.forEach((module) => {
      const key = module.group || 'Other'
      groups.set(key, [...(groups.get(key) ?? []), module])
    })
    return Array.from(groups.entries())
  }, [visibleModules])

  const knownPermissions = useMemo(
    () => new Set(moduleViews.flatMap((module) => module.permissions)),
    [moduleViews],
  )
  const extraPermissions = useMemo(
    () => form.permissions.filter((permission) => !knownPermissions.has(permission)).sort(),
    [form.permissions, knownPermissions],
  )
  const selectedSensitive = useMemo(
    () => form.permissions.filter((permission) => sensitive.has(permission)),
    [form.permissions, sensitive],
  )

  const assignedMembers = useMemo(() => assignments.data ?? [], [assignments.data])
  const assignedIds = useMemo(() => new Set(assignedMembers.map((member) => String(member.id))), [assignedMembers])
  const assignableMembers = useMemo(
    () => (team.data?.data ?? []).filter((member) => !assignedIds.has(String(member.id)) && String(member.id) !== String(user?.id ?? '')),
    [team.data, assignedIds, user?.id],
  )
  const isExpanded = (key: string) => Boolean(query) || expanded.has(key)

  const toggleModuleExpanded = (key: string) => {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const togglePermission = (permission: string, checked: boolean) => {
    setForm((current) => {
      const next = new Set(current.permissions)
      if (checked) next.add(permission)
      else next.delete(permission)
      return { ...current, permissions: Array.from(next) }
    })
  }

  const setModulePermissions = (module: ModulePermissionView, checked: boolean) => {
    setForm((current) => {
      const next = new Set(current.permissions)
      module.permissions.forEach((permission) => {
        if (checked) next.add(permission)
        else next.delete(permission)
      })
      return { ...current, permissions: Array.from(next) }
    })
  }

  const setScope = (key: string, value: string) => {
    setForm((current) => ({ ...current, dataScopes: { ...current.dataScopes, [key]: value } }))
  }

  const applyTemplate = (name: string) => {
    if (name === '__none__') {
      setForm((current) => ({ ...current, templateName: '' }))
      return
    }
    const template = templates.data?.find((item) => item.name === name)
    if (!template) return
    setForm((current) => ({
      ...current,
      templateName: template.name,
      description: template.description ?? current.description,
      responsibilities: template.responsibilities ?? current.responsibilities,
      category: template.category ?? current.category,
      permissions: Array.from(new Set(template.permissions ?? [])),
      dataScopes: { ...(template.dataScopes ?? {}) },
    }))
  }

  const openCreate = () => {
    const next = blankForm()
    setEditing(null)
    setForm(next)
    setBaseline(formSignature(next))
    setPermissionSearch('')
    setExpanded(new Set())
    setAssignUserId('')
    setEditorOpen(true)
  }

  const openEditor = (role: RoleRecord) => {
    const next = formFromRole(role)
    setEditing(role)
    setForm(next)
    setBaseline(formSignature(next))
    setPermissionSearch('')
    setExpanded(new Set())
    setAssignUserId('')
    setEditorOpen(true)
  }

  const requestCloseEditor = (open: boolean) => {
    if (!open && dirty) setDiscardOpen(true)
    else setEditorOpen(open)
  }

  const saveRole = async () => {
    if (!form.name.trim()) {
      toast.error('Enter a role name before saving')
      return
    }
    const payload = {
      name: form.name.trim(),
      description: form.description.trim(),
      responsibilities: form.responsibilities.trim(),
      category: form.category,
      permissions: Array.from(new Set(form.permissions)),
      dataScopes: form.dataScopes,
      ...(editing ? {} : { templateName: form.templateName || undefined }),
    }
    try {
      if (editing) await update.mutateAsync({ id: editing.id, ...payload })
      else await create.mutateAsync(payload)
      toast.success(editing ? 'Role updated' : 'Role created')
      setEditorOpen(false)
      setEditing(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const confirmDuplicate = async () => {
    if (!duplicateTarget) return
    try {
      await duplicate.mutateAsync({ id: duplicateTarget.id })
      toast.success('Role duplicated')
      setDuplicateTarget(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    try {
      await remove.mutateAsync(deleteTarget.id)
      toast.success('Role deleted')
      setDeleteTarget(null)
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const assignMember = async () => {
    if (!editing || !assignUserId) return
    try {
      await assign.mutateAsync({ id: editing.id, data: { userId: assignUserId } })
      toast.success('Role assigned to team member')
      setAssignUserId('')
      void assignments.refetch()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const columns: DataTableColumn<RoleRecord>[] = [
    {
      key: 'name',
      header: 'Role',
      sortable: true,
      render: (role) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-xs font-semibold">{role.name}</span>
            {role.isSystem || role.protected ? (
              <Badge variant="secondary">System</Badge>
            ) : (
              <Badge variant="outline">Custom</Badge>
            )}
          </div>
          <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{role.description || 'No description provided'}</p>
        </div>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      sortable: true,
      render: (role) => <Badge variant="outline">{role.category ?? 'Custom'}</Badge>,
    },
    {
      key: 'assignedCount',
      header: 'Assigned',
      sortable: true,
      render: (role) => (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Users className="h-3.5 w-3.5" /> {role.assignedCount ?? 0}
        </span>
      ),
    },
    {
      key: 'permissions',
      header: 'Permissions',
      render: (role) => <span className="text-xs text-muted-foreground">{(role.permissions ?? []).length} granted</span>,
    },
    {
      key: 'updatedAt',
      header: 'Updated',
      sortable: true,
      render: (role) => <span className="text-xs text-muted-foreground">{formatDate(role.updatedAt ?? role.createdAt)}</span>,
    },
    {
      key: 'actions',
      header: '',
      className: 'w-12',
      render: (role) => (
        <ActionMenu
          label={`Actions for ${role.name}`}
          actions={[
            {
              label: 'Edit role',
              icon: <Pencil className="h-3.5 w-3.5" />,
              onClick: () => openEditor(role),
              disabled: !canManage,
            },
            {
              label: 'Manage assignments',
              icon: <Users className="h-3.5 w-3.5" />,
              onClick: () => openEditor(role),
              disabled: !canManage,
            },
            {
              label: 'Duplicate',
              icon: <Copy className="h-3.5 w-3.5" />,
              onClick: () => setDuplicateTarget(role),
              disabled: !canManage,
            },
            {
              label: 'Delete',
              icon: <Trash2 className="h-3.5 w-3.5" />,
              onClick: () => setDeleteTarget(role),
              destructive: true,
              disabled: !canManage || role.isSystem || role.protected || (role.assignedCount ?? 0) > 0,
            },
          ]}
        />
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roles & Permissions"
        description="Design roles, grant module-level permissions, and control the data each role can access."
        actions={canManage ? (
          <>
            <Button variant="outline" size="sm" onClick={() => void roles.refetch()}>
              <RotateCcw className="h-4 w-4" /> Refresh
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" /> Create role
            </Button>
          </>
        ) : undefined}
      />

      {!canManage && (
        <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-800 dark:border-blue-500/20 dark:bg-blue-500/10 dark:text-blue-300">
          <ShieldCheck className="h-4 w-4 shrink-0" /> You have read-only access to roles. Contact a workspace administrator to make changes.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total roles', value: total, icon: KeyRound },
          { label: 'Custom roles', value: customCount, icon: ShieldCheck },
          { label: 'Assigned members', value: assignedTotal, icon: Users },
          { label: 'Available modules', value: moduleViews.length, icon: ShieldAlert },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="flex items-center justify-between gap-3 p-4">
              <div>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="mt-1 text-xl font-semibold tracking-tight">{stat.value}</p>
              </div>
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <stat.icon className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {roles.isError ? (
        <Card><ErrorState message={getErrorMessage(roles.error)} onRetry={() => void roles.refetch()} /></Card>
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          pagination={roles.data?.pagination}
          loading={roles.isLoading}
          page={page}
          limit={limit}
          sort={sort}
          order={order}
          search={search}
          onSearch={(value) => { setSearch(value); setPage(1) }}
          onPageChange={setPage}
          onLimitChange={(value) => { setLimit(value); setPage(1) }}
          onSort={(key) => {
            if (sort === key) setOrder(order === 'asc' ? 'desc' : 'asc')
            else { setSort(key); setOrder('asc') }
            setPage(1)
          }}
          onRowClick={(role) => canManage && openEditor(role)}
          searchPlaceholder="Search roles, descriptions, categories…"
          emptyTitle={search || category || systemFilter !== 'all' ? 'No matching roles' : 'No roles yet'}
          emptyDescription="Adjust your filters or create a role to define workspace access."
          toolbar={
            <>
              <Select value={category || '__all__'} onValueChange={(value) => { setCategory(value === '__all__' ? '' : value); setPage(1) }}>
                <SelectTrigger className="h-9 w-[160px]" aria-label="Filter by category">
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">All categories</SelectItem>
                  {ROLE_CATEGORIES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={systemFilter} onValueChange={(value) => { setSystemFilter(value); setPage(1) }}>
                <SelectTrigger className="h-9 w-[150px]" aria-label="Filter by role type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All role types</SelectItem>
                  <SelectItem value="system">System roles</SelectItem>
                  <SelectItem value="custom">Custom roles</SelectItem>
                </SelectContent>
              </Select>
            </>
          }
        />
      )}

      <Dialog open={editorOpen} onOpenChange={requestCloseEditor}>
        <DialogContent className="flex max-h-[92vh] max-w-5xl flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b px-6 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-6">
              <div>
                <DialogTitle>{editing ? `Edit ${editing.name}` : 'Create role'}</DialogTitle>
                <DialogDescription>
                  Define the role details, data boundaries and precise module permissions.
                </DialogDescription>
              </div>
              <Badge variant={dirty ? 'soft' : 'outline'} className="gap-1.5 whitespace-nowrap">
                {dirty ? <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> : <Check className="h-3 w-3" />}
                {dirty ? 'Unsaved changes' : 'All changes saved'}
              </Badge>
            </div>
          </DialogHeader>

          <div className="max-h-[calc(92vh-170px)] space-y-5 overflow-y-auto px-6 py-5">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> Role details</CardTitle>
                <CardDescription>Administrators can create, edit and duplicate custom roles. Built-in names are reserved.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="role-name">Role name <span className="text-destructive">*</span></Label>
                  <Input
                    id="role-name"
                    value={form.name}
                    disabled={!canManage || Boolean(editing?.isSystem)}
                    placeholder="e.g. Account Manager"
                    onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <Select value={form.category} onValueChange={(value) => setForm((current) => ({ ...current, category: value }))} disabled={!canManage}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ROLE_CATEGORIES.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Start from template</Label>
                  <Select value={form.templateName || '__none__'} onValueChange={applyTemplate} disabled={!canManage || Boolean(editing)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Blank role</SelectItem>
                      {templates.isLoading && <SelectItem value="__loading__" disabled>Loading templates…</SelectItem>}
                      {templates.data?.map((template) => (
                        <SelectItem key={template.name} value={template.name}>{template.name} · {template.category ?? 'Role'}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Templates apply to new roles and replace the current permission selection.</p>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="role-description">Description</Label>
                  <Textarea
                    id="role-description"
                    value={form.description}
                    disabled={!canManage}
                    rows={2}
                    placeholder="Short summary shown in the role list"
                    onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="role-responsibilities">Responsibilities</Label>
                  <Textarea
                    id="role-responsibilities"
                    value={form.responsibilities}
                    disabled={!canManage}
                    rows={3}
                    placeholder="What is this role accountable for?"
                    onChange={(event) => setForm((current) => ({ ...current, responsibilities: event.target.value }))}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> Data scope</CardTitle>
                <CardDescription>Choose the default visibility and override it per module where needed.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="max-w-xs space-y-1.5">
                  <Label>Default scope</Label>
                  <Select value={form.dataScopes.default ?? 'own'} onValueChange={(value) => setScope('default', value)} disabled={!canManage}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {DATA_SCOPES.map((scope) => <SelectItem key={scope} value={scope}>{DATA_SCOPE_LABELS[scope] ?? scope}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {matrix.isLoading ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {[0, 1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-14 w-full" />)}
                  </div>
                ) : matrix.isError ? (
                  <ErrorState message={getErrorMessage(matrix.error)} onRetry={() => void matrix.refetch()} />
                ) : (
                  <div className="grid max-h-52 gap-3 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3">
                    {modules.map((module) => (
                      <div key={module.key} className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">{module.label}</Label>
                        <Select
                          value={form.dataScopes[module.key] ?? form.dataScopes.default ?? 'own'}
                          onValueChange={(value) => setScope(module.key, value)}
                          disabled={!canManage}
                        >
                          <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {DATA_SCOPES.map((scope) => <SelectItem key={scope} value={scope}>{DATA_SCOPE_LABELS[scope] ?? scope}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Users className="h-4 w-4" /> Assigned users</CardTitle>
                <CardDescription>
                  {editing
                    ? `${assignedMembers.length} member${assignedMembers.length === 1 ? '' : 's'} currently use this role.`
                    : 'Save the role before assigning team members to it.'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {!editing ? (
                  <p className="rounded-lg border border-dashed px-4 py-6 text-center text-xs text-muted-foreground">Assignments become available after creation.</p>
                ) : assignments.isLoading ? (
                  <div className="grid gap-2 sm:grid-cols-2">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-12 w-full" />)}</div>
                ) : assignments.isError ? (
                  <ErrorState message={getErrorMessage(assignments.error)} onRetry={() => void assignments.refetch()} />
                ) : (
                  <div className="space-y-3">
                    {canManage && (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Select value={assignUserId} onValueChange={setAssignUserId} disabled={assignableMembers.length === 0 || assign.isPending}>
                          <SelectTrigger className="sm:max-w-sm"><SelectValue placeholder="Select a team member" /></SelectTrigger>
                          <SelectContent>
                            {assignableMembers.map((member) => (
                              <SelectItem key={String(member.id)} value={String(member.id)}>{member.name ?? member.email ?? 'Team member'}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button variant="outline" disabled={!assignUserId || assign.isPending} onClick={() => void assignMember()}>
                          Assign role
                        </Button>
                      </div>
                    )}
                    {assignedMembers.length === 0 ? (
                      <p className="rounded-lg border border-dashed px-4 py-6 text-center text-xs text-muted-foreground">No members are assigned to this role yet.</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {assignedMembers.map((member) => (
                          <div key={String(member.id)} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                            <Avatar className="h-8 w-8"><AvatarFallback>{initials(member.name)}</AvatarFallback></Avatar>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium">{member.name ?? 'Team member'}</p>
                              <p className="truncate text-[11px] text-muted-foreground">{member.email ?? ''}</p>
                            </div>
                            <StatusLabel active={member.isActive !== false} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  <ShieldCheck className="h-4 w-4" /> Permission matrix
                  <Badge variant="secondary">{form.permissions.length} selected</Badge>
                </CardTitle>
                <CardDescription>Grant only the actions each role needs. Sensitive actions are highlighted.</CardDescription>
                <div className="flex flex-col gap-2 pt-3 sm:flex-row sm:items-center">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={permissionSearch}
                      onChange={(event) => setPermissionSearch(event.target.value)}
                      placeholder="Search permissions or modules…"
                      className="h-9 pl-9"
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setExpanded(new Set(moduleViews.map((module) => module.key)))}
                  >
                    Expand all
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => setExpanded(new Set())}>Collapse all</Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {selectedSensitive.length > 0 && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                      This role includes {selectedSensitive.length} sensitive permission{selectedSensitive.length === 1 ? '' : 's'}. Members may be able to change security, billing, approvals or role assignments.
                    </span>
                  </div>
                )}
                {groupedModules.map(([group, items]) => (
                  <div key={group} className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{group}</p>
                    {items.map((module) => {
                      const all = module.permissions.length > 0 && module.permissions.every((permission) => selectedPermissions.has(permission))
                      const some = module.permissions.some((permission) => selectedPermissions.has(permission)) && !all
                      const open = isExpanded(module.key)
                      return (
                        <div key={module.key} className={cn('rounded-lg border', open && 'bg-muted/20')}>
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                            <div className="flex items-center gap-2">
                              <Checkbox
                                checked={all ? true : some ? 'indeterminate' : false}
                                disabled={!canManage || module.permissions.length === 0}
                                aria-label={`Select all ${module.label} permissions`}
                                onCheckedChange={(checked) => setModulePermissions(module, checked === true)}
                              />
                              <button
                                type="button"
                                className="flex items-center gap-1.5 text-xs font-semibold"
                                onClick={() => toggleModuleExpanded(module.key)}
                              >
                                {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                                {module.label}
                              </button>
                              <Badge variant="outline" className="text-[10px] font-normal">
                                {module.permissions.filter((permission) => selectedPermissions.has(permission)).length}/{module.permissions.length}
                              </Badge>
                            </div>
                            <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" disabled={!canManage} onClick={() => setModulePermissions(module, !all)}>
                              {all ? 'Clear all' : 'Select all'}
                            </Button>
                          </div>
                          {open && (
                            <div className="grid gap-x-4 gap-y-1 border-t px-3 py-3 sm:grid-cols-2 lg:grid-cols-3">
                              {module.permissions.map((permission) => {
                                const action = permission.split('.')[1] ?? ''
                                const warning = sensitive.has(permission)
                                return (
                                  <label key={permission} className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-1 hover:bg-accent/60">
                                    <Checkbox
                                      className="mt-0.5"
                                      checked={selectedPermissions.has(permission)}
                                      disabled={!canManage}
                                      onCheckedChange={(checked) => togglePermission(permission, checked === true)}
                                    />
                                    <span className="min-w-0">
                                      <span className="flex items-center gap-1.5 text-xs font-medium">
                                        {ACTION_LABELS[action] ?? action}
                                        {warning && <AlertTriangle className="h-3 w-3 text-amber-500" />}
                                      </span>
                                      <span className="block truncate font-mono text-[10px] text-muted-foreground">{permission}</span>
                                    </span>
                                  </label>
                                )
                              })}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                ))}
                {groupedModules.length === 0 && (
                  <p className="py-8 text-center text-xs text-muted-foreground">No permissions match your search.</p>
                )}
                {extraPermissions.length > 0 && (
                  <div className="rounded-lg border p-3">
                    <p className="mb-2 text-xs font-semibold">Additional granted permissions</p>
                    <div className="flex flex-wrap gap-2">
                      {extraPermissions.map((permission) => (
                        <Badge key={permission} variant={sensitive.has(permission) ? 'destructive' : 'soft'} className="gap-1.5 font-mono text-[10px] font-normal">
                          {permission}
                          {canManage && (
                            <button type="button" aria-label={`Remove ${permission}`} onClick={() => togglePermission(permission, false)}>
                              <span className="text-sm leading-none">×</span>
                            </button>
                          )}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <DialogFooter className="shrink-0 border-t px-6 py-4">
            <Button variant="outline" onClick={() => requestCloseEditor(false)}>{dirty ? 'Discard' : 'Cancel'}</Button>
            <Button disabled={!canManage || create.isPending || update.isPending} onClick={() => void saveRole()}>
              {create.isPending || update.isPending ? 'Saving…' : editing ? 'Save changes' : 'Create role'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmationDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        title="Discard unsaved changes?"
        description="Your edits to this role have not been saved and will be lost."
        confirmLabel="Discard changes"
        destructive
        onConfirm={() => { setDiscardOpen(false); setEditorOpen(false) }}
      />
      <ConfirmationDialog
        open={Boolean(duplicateTarget)}
        onOpenChange={(open) => !open && setDuplicateTarget(null)}
        title="Duplicate this role?"
        description={`A custom copy of ${duplicateTarget?.name ?? 'this role'} will be created with the same permissions and data scope.`}
        confirmLabel="Duplicate role"
        loading={duplicate.isPending}
        onConfirm={() => void confirmDuplicate()}
      />
      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete this role?"
        description={`${deleteTarget?.name ?? 'This role'} will be removed. Assigned roles must be reassigned before they can be deleted.`}
        confirmLabel="Delete role"
        destructive
        loading={remove.isPending}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}

function canAnyRoles(can: (permission: string) => boolean): boolean {
  return can('roles.write')
    || can('roles.create')
    || can('roles.edit')
    || can('roles.manage')
    || can('roles.delete')
}

function StatusLabel({ active }: { active: boolean }) {
  return (
    <Badge variant={active ? 'soft' : 'outline'} className={cn('text-[10px]', !active && 'text-muted-foreground')}>
      {active ? 'Active' : 'Inactive'}
    </Badge>
  )
}
