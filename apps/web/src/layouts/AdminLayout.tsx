import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity, BarChart3, Bell, Boxes, BriefcaseBusiness, CalendarClock, CheckCheck, ChevronLeft,
  ChevronRight, CircleUserRound, ClipboardList, Clock3, Command, FileText, FolderOpen, Gauge,
  GitPullRequest, KanbanSquare, KeyRound, Link2, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, PlugZap,
  Receipt, Search, Settings, ShieldCheck, Sun, Target, Users, Wallet, Workflow,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { usePermissions } from '@/hooks/usePermissions'
import { useDebounce } from '@/hooks/useDebounce'
import { api, assetUrl, getErrorMessage } from '@/lib/api'
import { asArray, cn, formatRelative, initials } from '@/lib/utils'
import type { DataRecord, Notification } from '@/types'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ErrorBoundary } from '@/components/shared/error-boundary'

interface NavItemDef {
  label: string
  to: string
  icon: LucideIcon
  permission?: string
}

const NAV_GROUPS: { label: string; items: NavItemDef[] }[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', to: '/app', icon: Gauge },
      { label: 'Advanced Reports', to: '/app/advanced-reports', icon: BarChart3, permission: 'reports.read' },
    ],
  },
  {
    label: 'Sales',
    items: [
      { label: 'Leads', to: '/app/leads', icon: Target, permission: 'leads.read' },
      { label: 'Enquiry Links', to: '/app/leads/enquiry-links', icon: Link2, permission: 'leads.write' },
      { label: 'Clients', to: '/app/clients', icon: Users, permission: 'clients.read' },
      { label: 'Follow-ups', to: '/app/followups', icon: CalendarClock, permission: 'followups.read' },
    ],
  },
  {
    label: 'Delivery',
    items: [
      { label: 'Projects', to: '/app/projects', icon: BriefcaseBusiness, permission: 'projects.read' },
      { label: 'Tasks', to: '/app/tasks', icon: ClipboardList, permission: 'tasks.read' },
      { label: 'Milestones', to: '/app/milestones', icon: KanbanSquare, permission: 'milestones.read' },
      { label: 'Time Logs', to: '/app/time-logs', icon: Clock3, permission: 'timeLogs.read' },
      { label: 'Change Requests', to: '/app/change-requests', icon: GitPullRequest, permission: 'changeRequests.read' },
      { label: 'Updates', to: '/app/updates', icon: Activity, permission: 'updates.read' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { label: 'Quotations', to: '/app/quotations', icon: FileText, permission: 'quotations.read' },
      { label: 'Payments', to: '/app/payments', icon: Wallet, permission: 'payments.read' },
      { label: 'Invoices', to: '/app/invoices', icon: Receipt, permission: 'invoices.read' },
      { label: 'Expenses', to: '/app/expenses', icon: Wallet, permission: 'expenses.read' },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { label: 'Documents', to: '/app/documents', icon: FolderOpen, permission: 'documents.read' },
      { label: 'Activities', to: '/app/activities', icon: Activity, permission: 'activities.read' },
      { label: 'Notifications', to: '/app/notifications', icon: Bell, permission: 'notifications.read' },
      { label: 'Reports', to: '/app/reports', icon: BarChart3, permission: 'reports.read' },
      { label: 'Automation', to: '/app/automation', icon: Workflow, permission: 'automation.read' },
      { label: 'Providers', to: '/app/providers', icon: PlugZap, permission: 'integrations.read' },
      { label: 'Onboarding', to: '/app/onboarding', icon: CheckCheck },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Workspace Settings', to: '/app/workspace', icon: Boxes, permission: 'settings.read' },
      { label: 'Team', to: '/app/team', icon: CircleUserRound, permission: 'team.read' },
      { label: 'Roles & Permissions', to: '/app/roles', icon: KeyRound, permission: 'roles.read' },
      { label: 'Settings', to: '/app/settings', icon: Settings, permission: 'settings.read' },
      { label: 'Security', to: '/app/security', icon: ShieldCheck, permission: 'security.read' },
      { label: 'Integrations', to: '/app/integrations', icon: PlugZap, permission: 'integrations.read' },
      { label: 'Audit Log', to: '/app/audit', icon: ShieldCheck, permission: 'settings.read' },
    ],
  },
]

const ROUTE_LABELS: Record<string, string> = {
  app: 'Workspace',
  leads: 'Leads',
  'enquiry-links': 'Enquiry Links',
  clients: 'Clients',
  followups: 'Follow-ups',
  projects: 'Projects',
  tasks: 'Tasks',
  milestones: 'Milestones',
  'time-logs': 'Time Logs',
  'change-requests': 'Change Requests',
  updates: 'Updates',
  quotations: 'Quotations',
  payments: 'Payments',
  invoices: 'Invoices',
  expenses: 'Expenses',
  documents: 'Documents',
  activities: 'Activities',
  notifications: 'Notifications',
  reports: 'Reports',
  'advanced-reports': 'Advanced Reports',
  automation: 'Automation',
  providers: 'Providers',
  onboarding: 'Onboarding',
  workspace: 'Workspace Settings',
  team: 'Team',
  roles: 'Roles & Permissions',
  settings: 'Settings',
  security: 'Security',
  integrations: 'Integrations',
  audit: 'Audit Log',
}

function SidebarNav({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { can } = usePermissions()
  const groups = NAV_GROUPS
    .map((group) => ({ ...group, items: group.items.filter((item) => !item.permission || can(item.permission)) }))
    .filter((group) => group.items.length > 0)

  return (
    <nav className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {groups.map((group) => (
        <div key={group.label}>
          {!collapsed && (
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              {group.label}
            </p>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const link = (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/app'}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex h-9 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors',
                      collapsed && 'justify-center px-0',
                      isActive
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white',
                    )
                  }
                  title={collapsed ? item.label : undefined}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              )
              return collapsed ? (
                <Tooltip key={item.to}>
                  <TooltipTrigger asChild>{link}</TooltipTrigger>
                  <TooltipContent side="right">{item.label}</TooltipContent>
                </Tooltip>
              ) : (
                link
              )
            })}
          </div>
        </div>
      ))}
    </nav>
  )
}

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <Link to="/app" className={cn('flex h-16 shrink-0 items-center gap-2.5 border-b border-white/10 px-5', collapsed && 'justify-center px-0')}>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-400 to-blue-600 text-white shadow-lg shadow-blue-900/40">
        <Boxes className="h-4 w-4" />
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-white">TeamRefine</p>
          <p className="text-[10px] uppercase tracking-wider text-slate-400">CRM Workspace</p>
        </div>
      )}
    </Link>
  )
}

function GlobalSearch({ open, onOpenChange }: { open: boolean; onOpenChange: (value: boolean) => void }) {
  const [query, setQuery] = useState('')
  const debounced = useDebounce(query, 300)
  const navigate = useNavigate()

  const search = useQuery({
    queryKey: ['global-search', debounced],
    queryFn: () => api.get<unknown>('/search', { q: debounced }),
    enabled: debounced.trim().length >= 2 && open,
  })

  const grouped = (search.data as { results?: Record<string, DataRecord[]> } | undefined)?.results
  const results = (grouped ? Object.values(grouped).flat() : asArray<DataRecord>(search.data)).slice(0, 8)

  const openResult = (result: DataRecord) => {
    const type = String(result.type ?? result.entityType ?? '').toLowerCase()
    const id = result.id
    const section = type.includes('lead') ? 'leads'
      : type.includes('client') ? 'clients'
      : type.includes('project') ? 'projects'
      : type.includes('task') ? 'tasks'
      : type.includes('quotation') ? 'quotations'
      : type.includes('payment') ? 'payments'
      : type.includes('milestone') ? 'milestones'
      : type.includes('follow') ? 'followups'
      : ''
    onOpenChange(false)
    setQuery('')
    if (section && id) navigate(`/app/${section}/${id}`)
    else if (result.url) navigate(String(result.url))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl overflow-hidden p-0">
        <DialogHeader className="sr-only">
          <DialogTitle>Global search</DialogTitle>
          <DialogDescription>Search across leads, clients, projects and more</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-3 border-b px-4">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search leads, clients, projects…"
            className="h-12 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
          />
          <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">ESC</kbd>
        </div>
        <div className="max-h-[360px] min-h-[160px] overflow-y-auto p-2">
          {debounced.length < 2 ? (
            <p className="px-3 py-10 text-center text-xs text-muted-foreground">Type at least 2 characters to search</p>
          ) : search.isLoading ? (
            <div className="space-y-2 p-2">{[0, 1, 2, 3].map((item) => <Skeleton key={item} className="h-10 w-full" />)}</div>
          ) : search.isError ? (
            <p className="px-3 py-10 text-center text-xs text-destructive">{getErrorMessage(search.error)}</p>
          ) : results.length === 0 ? (
            <p className="px-3 py-10 text-center text-xs text-muted-foreground">No matches for “{debounced}”</p>
          ) : (
            results.map((result, index) => (
              <button
                key={String(result.id ?? index)}
                type="button"
                onClick={() => openResult(result)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-accent"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Search className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{result.name ?? result.title ?? result.company ?? 'Result'}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{result.email ?? result.type ?? result.entityType ?? 'Record'}</p>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground" />
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function NotificationMenu() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const count = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => api.get<{ unread: number }>('/notifications/unread-count'),
    refetchInterval: 30_000,
  })
  const query = useQuery({
    queryKey: ['notifications', 'topbar'],
    queryFn: () => api.get<{ data: Notification[]; unread?: number }>('/notifications', { limit: 8, sort: 'createdAt', order: 'desc' }),
    refetchInterval: 60_000,
  })
  const notifications = asArray<Notification>(query.data?.data ?? [])
  const unread = count.data?.unread ?? 0

  const refresh = () => {
    void count.refetch()
    void query.refetch()
    void queryClient.invalidateQueries({ queryKey: ['notifications'] })
  }

  const markRead = async (id: string) => {
    try {
      await api.post(`/notifications/${id}/read`)
      refresh()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const markAll = async () => {
    try {
      await api.post('/notifications/read-all')
      refresh()
      toast.success('All notifications marked as read')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
          <Bell className="h-[18px] w-[18px]" />
          {unread > 0 && (
            <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[9px] font-bold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2.5">
          <p className="text-sm font-semibold">Notifications {unread > 0 && <span className="text-xs font-normal text-muted-foreground">({unread} unread)</span>}</p>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" disabled={unread === 0} onClick={() => void markAll()}>
            <CheckCheck className="h-3.5 w-3.5" /> Mark all
          </Button>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {query.isLoading ? (
            <div className="space-y-2 p-3">{[0, 1, 2].map((item) => <Skeleton key={item} className="h-12 w-full" />)}</div>
          ) : query.isError ? (
            <p className="px-4 py-8 text-center text-xs text-destructive">{getErrorMessage(query.error)}</p>
          ) : notifications.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">You're all caught up.</p>
          ) : (
            notifications.map((notification) => {
              const isUnread = !notification.read && !notification.isRead
              return (
                <DropdownMenuItem
                  key={String(notification.id ?? notification._id)}
                  className={cn('flex-col items-start gap-0.5 rounded-none px-4 py-3', isUnread && 'bg-primary/5')}
                  onSelect={() => {
                    if (isUnread) void markRead(notification.id)
                    if (notification.link) navigate(notification.link)
                    else navigate('/app/notifications')
                  }}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className={cn('truncate text-xs', isUnread ? 'font-semibold' : 'font-medium')}>{notification.title}</span>
                    {isUnread && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
                  </div>
                  <span className="line-clamp-2 text-[11px] text-muted-foreground">{notification.message}</span>
                  <div className="mt-1 flex w-full items-center justify-between gap-2">
                    <span className="text-[10px] text-muted-foreground">{formatRelative(notification.createdAt)}</span>
                    <span className="flex items-center gap-2">
                      {notification.category && <span className="text-[10px] text-muted-foreground">{notification.category}</span>}
                      {isUnread && (
                        <button
                          type="button"
                          className="text-[10px] font-medium text-primary hover:underline"
                          onClick={(event) => {
                            event.stopPropagation()
                            void markRead(notification.id)
                          }}
                        >
                          Mark read
                        </button>
                      )}
                    </span>
                  </div>
                </DropdownMenuItem>
              )
            })
          )}
        </div>
        <DropdownMenuItem className="justify-center border-t text-xs text-primary" onSelect={() => navigate('/app/notifications')}>
          View all notifications
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Topbar({
  collapsed,
  onToggleCollapse,
  onOpenMobile,
  onOpenSearch,
}: {
  collapsed: boolean
  onToggleCollapse: () => void
  onOpenMobile: () => void
  onOpenSearch: () => void
}) {
  const { user, logout } = useAuth()
  const { resolvedTheme, toggleTheme } = useTheme()
  const location = useLocation()
  const navigate = useNavigate()

  const crumbs = useMemo(() => {
    const segments = location.pathname.split('/').filter(Boolean)
    return segments.map((segment, index) => ({
      label: ROUTE_LABELS[segment] ?? segment.replace(/-/g, ' '),
      to: `/${segments.slice(0, index + 1).join('/')}`,
    }))
  }, [location.pathname])

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/90 px-4 backdrop-blur-xl sm:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={onOpenMobile} aria-label="Open menu">
        <Menu className="h-5 w-5" />
      </Button>
      <Button variant="ghost" size="icon" className="hidden lg:inline-flex" onClick={onToggleCollapse} aria-label="Toggle sidebar">
        {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
      </Button>

      <div className="hidden min-w-0 items-center gap-1.5 text-sm md:flex">
        {crumbs.map((crumb, index) => (
          <span key={crumb.to} className="flex items-center gap-1.5">
            {index > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/60" />}
            <Link
              to={crumb.to}
              className={cn('truncate', index === crumbs.length - 1 ? 'font-medium text-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              {crumb.label}
            </Link>
          </span>
        ))}
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenSearch}
          className="hidden h-9 items-center gap-2 rounded-lg border bg-card px-3 text-xs text-muted-foreground transition-colors hover:bg-accent sm:flex lg:w-64"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="flex-1 text-left">Search anything…</span>
          <kbd className="flex items-center gap-0.5 rounded border bg-muted px-1.5 py-0.5 text-[10px]">
            <Command className="h-2.5 w-2.5" />K
          </kbd>
        </button>
        <Button variant="ghost" size="icon" className="sm:hidden" onClick={onOpenSearch} aria-label="Search">
          <Search className="h-[18px] w-[18px]" />
        </Button>
        <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="Toggle theme">
          {resolvedTheme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
        </Button>
        <NotificationMenu />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="ml-1 flex items-center gap-2 rounded-lg p-1 pr-2 transition-colors hover:bg-accent">
              <Avatar className="h-8 w-8">
                <AvatarImage src={assetUrl(user?.avatar)} alt={user?.name} />
                <AvatarFallback>{initials(user?.name)}</AvatarFallback>
              </Avatar>
              <div className="hidden text-left lg:block">
                <p className="max-w-[120px] truncate text-xs font-semibold">{user?.name ?? 'User'}</p>
                <p className="text-[10px] text-muted-foreground">{user?.role ?? 'Member'}</p>
              </div>
              <ChevronLeft className="hidden h-3.5 w-3.5 rotate-90 text-muted-foreground lg:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="normal-case">
              <p className="text-sm font-semibold text-foreground">{user?.name}</p>
              <p className="text-[11px] font-normal text-muted-foreground">{user?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate('/app/settings')}><Settings className="h-4 w-4" /> Settings</DropdownMenuItem>
            <DropdownMenuItem onSelect={toggleTheme}>
              {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => void logout().then(() => navigate('/login'))}>
              <LogOut className="h-4 w-4" /> Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}

export function AdminLayout() {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('tr_sidebar_collapsed') === 'true')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen(true)
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const toggleCollapse = () => {
    setCollapsed((value) => {
      localStorage.setItem('tr_sidebar_collapsed', String(!value))
      return !value
    })
  }

  const sidebarContent = (isCollapsed: boolean): ReactNode => (
    <div className="flex h-full flex-col bg-navy-950">
      <Brand collapsed={isCollapsed} />
      <SidebarNav collapsed={isCollapsed} onNavigate={() => setMobileOpen(false)} />
      <div className="space-y-2 border-t border-white/10 p-3">
        <div className={cn('flex items-center gap-2 rounded-lg px-3 py-2 text-[11px] text-slate-400', isCollapsed && 'justify-center px-0')}>
          <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400">Live</Badge>
          {!isCollapsed && <span>All systems operational</span>}
        </div>
        <Button
          variant="ghost"
          className="w-full justify-start text-slate-300 hover:bg-white/10 hover:text-white"
          onClick={toggleCollapse}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          {!isCollapsed && 'Collapse sidebar'}
        </Button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-background">
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden transition-[width] duration-200 lg:block',
          collapsed ? 'w-[72px]' : 'w-[248px]',
        )}
      >
        {sidebarContent(collapsed)}
      </aside>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[270px] border-0 bg-navy-950 p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          {sidebarContent(false)}
        </SheetContent>
      </Sheet>

      <div className={cn('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-[248px]')}>
        <Topbar
          collapsed={collapsed}
          onToggleCollapse={toggleCollapse}
          onOpenMobile={() => setMobileOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
        />
        <main className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 lg:p-8">
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </main>
      </div>
      <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
    </div>
  )
}
