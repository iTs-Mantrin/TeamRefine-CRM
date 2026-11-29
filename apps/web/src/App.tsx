import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { useTheme } from '@/context/ThemeContext'
import { SettingsProvider } from '@/context/SettingsContext'
import { PermissionRoute, ProtectedRoute, PublicOnlyRoute } from '@/components/RouteGuards'
import { AdminLayout } from '@/layouts/AdminLayout'

const LoginPage = lazy(() => import('@/pages/auth/LoginPage').then((module) => ({ default: module.LoginPage })))
const ForgotPasswordPage = lazy(() => import('@/pages/auth/ForgotPasswordPage').then((module) => ({ default: module.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('@/pages/auth/ResetPasswordPage').then((module) => ({ default: module.ResetPasswordPage })))
const DashboardPage = lazy(() => import('@/pages/dashboard/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const LeadsPage = lazy(() => import('@/pages/leads/LeadsPage').then((module) => ({ default: module.LeadsPage })))
const EnquiryLinksPage = lazy(() => import('@/pages/leads/EnquiryLinksPage').then((module) => ({ default: module.EnquiryLinksPage })))
const EnquiryFormPage = lazy(() => import('@/pages/leads/EnquiryFormPage').then((module) => ({ default: module.EnquiryFormPage })))
const ClientsPage = lazy(() => import('@/pages/clients/ClientsPage').then((module) => ({ default: module.ClientsPage })))
const ClientDetailPage = lazy(() => import('@/pages/clients/ClientDetailPage').then((module) => ({ default: module.ClientDetailPage })))
const ProjectsPage = lazy(() => import('@/pages/projects/ProjectsPage').then((module) => ({ default: module.ProjectsPage })))
const ProjectDetailPage = lazy(() => import('@/pages/projects/ProjectDetailPage').then((module) => ({ default: module.ProjectDetailPage })))
const TasksPage = lazy(() => import('@/pages/tasks/TasksPage').then((module) => ({ default: module.TasksPage })))
const MilestonesPage = lazy(() => import('@/pages/milestones/MilestonesPage').then((module) => ({ default: module.MilestonesPage })))
const FollowUpsPage = lazy(() => import('@/pages/followups/FollowUpsPage').then((module) => ({ default: module.FollowUpsPage })))
const QuotationsPage = lazy(() => import('@/pages/quotations/QuotationsPage').then((module) => ({ default: module.QuotationsPage })))
const PaymentsPage = lazy(() => import('@/pages/payments/PaymentsPage').then((module) => ({ default: module.PaymentsPage })))
const InvoicesPage = lazy(() => import('@/pages/invoices/InvoicesPage').then((module) => ({ default: module.InvoicesPage })))
const ExpensesPage = lazy(() => import('@/pages/expenses/ExpensesPage').then((module) => ({ default: module.ExpensesPage })))
const TimeLogsPage = lazy(() => import('@/pages/time-logs/TimeLogsPage').then((module) => ({ default: module.TimeLogsPage })))
const ChangeRequestsPage = lazy(() => import('@/pages/change-requests/ChangeRequestsPage').then((module) => ({ default: module.ChangeRequestsPage })))
const UpdatesPage = lazy(() => import('@/pages/updates/UpdatesPage').then((module) => ({ default: module.UpdatesPage })))
const ActivitiesPage = lazy(() => import('@/pages/activities/ActivitiesPage').then((module) => ({ default: module.ActivitiesPage })))
const DocumentsPage = lazy(() => import('@/pages/documents/DocumentsPage').then((module) => ({ default: module.DocumentsPage })))
const NotificationsPage = lazy(() => import('@/pages/notifications/NotificationsPage').then((module) => ({ default: module.NotificationsPage })))
const ReportsPage = lazy(() => import('@/pages/reports/ReportsPage').then((module) => ({ default: module.ReportsPage })))
const AdvancedReportsPage = lazy(() => import('@/pages/advanced-reports/AdvancedReportsPage').then((module) => ({ default: module.AdvancedReportsPage })))
const AutomationPage = lazy(() => import('@/pages/automation/AutomationPage').then((module) => ({ default: module.AutomationPage })))
const ProvidersPage = lazy(() => import('@/pages/providers/ProvidersPage').then((module) => ({ default: module.ProvidersPage })))
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage').then((module) => ({ default: module.SettingsPage })))
const SecurityPage = lazy(() => import('@/pages/security/SecurityPage').then((module) => ({ default: module.SecurityPage })))
const WorkspacePage = lazy(() => import('@/pages/workspace/WorkspacePage').then((module) => ({ default: module.WorkspacePage })))
const OnboardingPage = lazy(() => import('@/pages/onboarding/OnboardingPage').then((module) => ({ default: module.OnboardingPage })))
const TeamPage = lazy(() => import('@/pages/team/TeamPage').then((module) => ({ default: module.TeamPage })))
const IntegrationsPage = lazy(() => import('@/pages/integrations/IntegrationsPage').then((module) => ({ default: module.IntegrationsPage })))
const AuditLogsPage = lazy(() => import('@/pages/audit/AuditLogsPage').then((module) => ({ default: module.AuditLogsPage })))
const RolesPermissionsPage = lazy(() => import('@/pages/roles/RolesPermissionsPage').then((module) => ({ default: module.RolesPermissionsPage })))
const PortalPage = lazy(() => import('@/pages/portal/PortalPage').then((module) => ({ default: module.PortalPage })))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })))

function AdminShell() {
  return (
    <SettingsProvider>
      <AdminLayout />
    </SettingsProvider>
  )
}

function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
    </div>
  )
}

export default function App() {
  const { resolvedTheme } = useTheme()

  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<Navigate to="/app" replace />} />
          <Route element={<PublicOnlyRoute />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/app" element={<AdminShell />}>
              <Route index element={<DashboardPage />} />
              <Route path="leads" element={<PermissionRoute permission="leads.read"><LeadsPage /></PermissionRoute>} />
              <Route path="leads/enquiry-links" element={<PermissionRoute permission="leads.read"><EnquiryLinksPage /></PermissionRoute>} />
              <Route path="leads/:id" element={<PermissionRoute permission="leads.read"><LeadsPage /></PermissionRoute>} />
              <Route path="clients" element={<PermissionRoute permission="clients.read"><ClientsPage /></PermissionRoute>} />
              <Route path="clients/:id" element={<PermissionRoute permission="clients.read"><ClientDetailPage /></PermissionRoute>} />
              <Route path="projects" element={<PermissionRoute permission="projects.read"><ProjectsPage /></PermissionRoute>} />
              <Route path="projects/:id" element={<PermissionRoute permission="projects.read"><ProjectDetailPage /></PermissionRoute>} />
              <Route path="tasks" element={<PermissionRoute permission="tasks.read"><TasksPage /></PermissionRoute>} />
              <Route path="milestones" element={<PermissionRoute permission="milestones.read"><MilestonesPage /></PermissionRoute>} />
              <Route path="followups" element={<PermissionRoute permission="followups.read"><FollowUpsPage /></PermissionRoute>} />
              <Route path="quotations" element={<PermissionRoute permission="quotations.read"><QuotationsPage /></PermissionRoute>} />
              <Route path="payments" element={<PermissionRoute permission="payments.read"><PaymentsPage /></PermissionRoute>} />
              <Route path="invoices" element={<PermissionRoute permission="invoices.read"><InvoicesPage /></PermissionRoute>} />
              <Route path="expenses" element={<PermissionRoute permission="expenses.read"><ExpensesPage /></PermissionRoute>} />
              <Route path="time-logs" element={<PermissionRoute permission="timeLogs.read"><TimeLogsPage /></PermissionRoute>} />
              <Route path="change-requests" element={<PermissionRoute permission="changeRequests.read"><ChangeRequestsPage /></PermissionRoute>} />
              <Route path="updates" element={<PermissionRoute permission="updates.read"><UpdatesPage /></PermissionRoute>} />
              <Route path="activities" element={<PermissionRoute permission="activities.read"><ActivitiesPage /></PermissionRoute>} />
              <Route path="documents" element={<PermissionRoute permission="documents.read"><DocumentsPage /></PermissionRoute>} />
              <Route path="notifications" element={<PermissionRoute permission="notifications.read"><NotificationsPage /></PermissionRoute>} />
              <Route path="reports" element={<PermissionRoute permission="reports.read"><ReportsPage /></PermissionRoute>} />
              <Route path="advanced-reports" element={<PermissionRoute permission="reports.read"><AdvancedReportsPage /></PermissionRoute>} />
              <Route path="automation" element={<PermissionRoute permission="automation.read"><AutomationPage /></PermissionRoute>} />
              <Route path="providers" element={<PermissionRoute permission="integrations.read"><ProvidersPage /></PermissionRoute>} />
              <Route path="settings" element={<PermissionRoute permission="settings.read"><SettingsPage /></PermissionRoute>} />
              <Route path="security" element={<PermissionRoute permission="security.read"><SecurityPage /></PermissionRoute>} />
              <Route path="workspace" element={<PermissionRoute permission="settings.read"><WorkspacePage /></PermissionRoute>} />
              <Route path="onboarding" element={<OnboardingPage />} />
              <Route path="team" element={<PermissionRoute permission="team.read"><TeamPage /></PermissionRoute>} />
              <Route path="integrations" element={<PermissionRoute permission="integrations.read"><IntegrationsPage /></PermissionRoute>} />
              <Route path="roles" element={<PermissionRoute permission="roles.read"><RolesPermissionsPage /></PermissionRoute>} />
              <Route path="audit" element={<PermissionRoute permission="settings.read"><AuditLogsPage /></PermissionRoute>} />
            </Route>
          </Route>

          <Route path="/portal/:token" element={<PortalPage />} />
          <Route path="/enquiry/:token" element={<EnquiryFormPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <Toaster position="top-right" theme={resolvedTheme} richColors closeButton />
    </BrowserRouter>
  )
}
