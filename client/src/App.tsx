import { userRole as roleOf } from "@/lib/utils";
import { Suspense, useEffect, useLayoutEffect, type ReactNode } from "react";
import { Switch, Route, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { ClientAppMoved, clientAppUrl } from "@/components/ClientAppMoved";
import { showsClientAppMoved } from "@/lib/client-app";
import { useLocation } from "wouter";
import { ThemeProvider } from "@/components/shell/ThemeProvider";
import { AppShell } from "@/components/shell/AppShell";
import { PageBoundary } from "@/components/shell/PageBoundary";
import { lazyPage } from "@/lib/page-code";
import { sendProblem } from "@/lib/problem-sender";
import { sendProblems } from "@/lib/problems";
import { clientPath, legacyRouteToTab } from "@/lib/client-routes";

// Lazy-loaded pages — each loads only when navigated to
const Dashboard = lazyPage(() => import("@/pages/Dashboard"));
const CoachTodayPage = lazyPage(() => import("@/pages/CoachTodayPage"));
const CoachClientsPage = lazyPage(() => import("@/pages/CoachClientsPage"));
const CoachClaimPage = lazyPage(() => import("@/pages/CoachClaimPage"));
const CoachCompletedPage = lazyPage(() => import("@/pages/CoachCompletedPage"));
const AdminDashboard = lazyPage(() => import("@/pages/AdminDashboard"));
const AdminCoachesPage = lazyPage(() => import("@/pages/AdminCoachesPage"));
const AdminProblemsPage = lazyPage(() => import("@/pages/AdminProblemsPage"));
const AdminClientsPage = lazyPage(() => import("@/pages/AdminClientsPage"));
const AdminBusinessPage = lazyPage(() => import("@/pages/AdminBusinessPage"));
const AdminPayoutsPage = lazyPage(() => import("@/pages/AdminPayoutsPage"));
const CoachProfilePage = lazyPage(() => import("@/pages/CoachProfilePage"));
const TemplateBuilderPage = lazyPage(() => import("@/pages/TemplateBuilderPage"));
const FoodListPage = lazyPage(() => import("@/pages/FoodListPage"));
const CheckIns = lazyPage(() => import("@/pages/CheckIns"));
const Measurements = lazyPage(() => import("@/pages/Measurements"));
const Plans = lazyPage(() => import("@/pages/Plans"));
const WeeklyFeedback = lazyPage(() => import("@/pages/WeeklyFeedback"));
const Media = lazyPage(() => import("@/pages/Media"));
const Profile = lazyPage(() => import("@/pages/Profile"));
const WorkoutLogs = lazyPage(() => import("@/pages/WorkoutLogs"));
const ClientWorkspace = lazyPage(() => import("@/pages/client/ClientWorkspace"));
const Login = lazyPage(() => import("@/pages/Login"));
const ResetPassword = lazyPage(() => import("@/pages/ResetPassword"));
const Privacy = lazyPage(() => import("@/pages/Privacy"));
const NotFound = lazyPage(() => import("@/pages/not-found"));

function PageLoader() {
  return (
    <div className="flex items-center justify-center min-h-[50vh] w-full">
      <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

function Router() {
  const { user, viewedUserId, setViewedUserId, viewedCoachId } = useAuth();
  const role = roleOf(user);
  const [location] = useLocation();
  // Today and the roster mean no client is being viewed (also when reached with the browser's back/forward buttons).
  useEffect(() => {
    if (viewedUserId && (location === '/coach/today' || location === '/coach/clients' || location === '/admin/clients')) setViewedUserId(null);
  }, [location, viewedUserId, setViewedUserId]);
  // A coach or admin who is viewing a client belongs on that client's page, not on the old stand-alone routes.
  const legacy = (path: string, page: ReactNode) => {
    const tab = legacyRouteToTab(path);
    if ((role === 'coach' || role === 'admin') && viewedUserId && tab) return <Redirect replace to={clientPath(viewedUserId, tab)} />;
    return page;
  };

  return (
    <PageBoundary><Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/login" component={Login} />
        <Route path="/reset-password" component={ResetPassword} />
        <Route path="/privacy" component={Privacy} />
        <Route path="/">
          <ProtectedRoute>
            {role === 'admin' && !viewedCoachId ? (
              <Redirect replace to="/admin/dashboard" />
            ) : role === 'admin' && viewedCoachId && !viewedUserId ? (
              <Redirect replace to="/coach/today" />
            ) : role === 'coach' && !viewedUserId ? (
              <Redirect replace to="/coach/today" />
            ) : (
              legacy('/', <Dashboard />)
            )}
          </ProtectedRoute>
        </Route>
        <Route path="/clients/:id/:tab?">
          {(params) => (
            <ProtectedRoute>
              {role === 'coach' || role === 'admin' ? <ClientWorkspace id={params.id} tab={params.tab} /> : <Redirect replace to="/" />}
            </ProtectedRoute>
          )}
        </Route>
        {/* Admin Routes */}
        <Route path="/admin/dashboard">
          <ProtectedRoute>
            <AdminDashboard />
          </ProtectedRoute>
        </Route>
        <Route path="/admin/coaches">
          <ProtectedRoute>
            <AdminCoachesPage />
          </ProtectedRoute>
        </Route>
        <Route path="/admin/coaches/:id/profile">
          {(params) => (
            <ProtectedRoute>
              {role === 'admin' ? <CoachProfilePage coachId={params.id} /> : <Redirect replace to={role === 'coach' ? '/coach/today' : '/'} />}
            </ProtectedRoute>
          )}
        </Route>
        <Route path="/admin/clients">
          <ProtectedRoute>
            <AdminClientsPage />
          </ProtectedRoute>
        </Route>
        <Route path="/admin/business">
          <ProtectedRoute>
            <AdminBusinessPage />
          </ProtectedRoute>
        </Route>
        <Route path="/admin/payouts">
          <ProtectedRoute>
            <AdminPayoutsPage />
          </ProtectedRoute>
        </Route>
        <Route path="/admin/templates">
          <ProtectedRoute>
            <TemplateBuilderPage />
          </ProtectedRoute>
        </Route>
        <Route path="/admin/problems">
          <ProtectedRoute>
            {role === 'admin' ? <AdminProblemsPage />
              // Not to "/" for a coach: that would redirect again, and of two redirects in a row only the first happens.
              : <Redirect replace to={role === 'coach' ? '/coach/today' : '/'} />}
          </ProtectedRoute>
        </Route>
        {/* Coach Routes */}
        <Route path="/coach/today">
          <ProtectedRoute>
            <CoachTodayPage />
          </ProtectedRoute>
        </Route>
        <Route path="/coach/clients">
          <ProtectedRoute>
            <CoachClientsPage />
          </ProtectedRoute>
        </Route>
        <Route path="/coach/claim">
          <ProtectedRoute>
            <CoachClaimPage />
          </ProtectedRoute>
        </Route>
        <Route path="/coach/completed">
          <ProtectedRoute>
            <CoachCompletedPage />
          </ProtectedRoute>
        </Route>
        <Route path="/coach/profile">
          <ProtectedRoute>
            {role === 'coach' && user ? <CoachProfilePage coachId={user.id} mine />
              // An admin has no profile. Who is viewing as a coach means that coach's.
              : <Redirect replace to={role !== 'admin' ? '/' : viewedCoachId ? `/admin/coaches/${viewedCoachId}/profile` : '/admin/coaches'} />}
          </ProtectedRoute>
        </Route>
        <Route path="/coach/templates">
          <ProtectedRoute>
            <TemplateBuilderPage />
          </ProtectedRoute>
        </Route>
        <Route path="/foods">
          <ProtectedRoute>
            {role === 'coach' || role === 'admin' ? <FoodListPage /> : <Redirect replace to="/" />}
          </ProtectedRoute>
        </Route>
        <Route path="/check-ins">
          <ProtectedRoute>
            {legacy('/check-ins', <CheckIns />)}
          </ProtectedRoute>
        </Route>
        <Route path="/measurements">
          <ProtectedRoute>
            {legacy('/measurements', <Measurements />)}
          </ProtectedRoute>
        </Route>
        <Route path="/plans">
          <ProtectedRoute>
            {legacy('/plans', <Plans />)}
          </ProtectedRoute>
        </Route>
        <Route path="/weekly-feedback">
          <ProtectedRoute>
            {legacy('/weekly-feedback', <WeeklyFeedback />)}
          </ProtectedRoute>
        </Route>
        <Route path="/media">
          <ProtectedRoute>
            {legacy('/media', <Media />)}
          </ProtectedRoute>
        </Route>
        <Route path="/workout-logs">
          <ProtectedRoute>
            {legacy('/workout-logs', <WorkoutLogs />)}
          </ProtectedRoute>
        </Route>
        <Route path="/profile">
          <ProtectedRoute>
            {legacy('/profile', <Profile />)}
          </ProtectedRoute>
        </Route>
        <Route component={NotFound} />
      </Switch>
    </Suspense></PageBoundary>
  );
}

/**
 * Problems are reported for a coach or an admin, and not while developing. Outside the page boundary, so also when nothing inside it can be
 * drawn; and before it and in a layout effect, so that it knows who signed in when the first thing they see breaks.
 */
function ProblemReports() {
  const { user, loading } = useAuth();
  const role = roleOf(user);
  useLayoutEffect(() => { sendProblems(loading ? undefined : import.meta.env.PROD && (role === 'coach' || role === 'admin') ? sendProblem : null); }, [loading, role]);
  return null;
}

function AppContent() {
  // IMPORTANT: All hooks must be called unconditionally at the top
  const { user, loading, passwordRecoveryPending } = useAuth();
  const [location] = useLocation();

  // Show full-screen loader while auth is initializing
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen w-full">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  // Show minimal layout for login/reset-password pages (no sidebar/header) - centered
  if (!user || passwordRecoveryPending) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center">
        <Router />
      </div>
    );
  }

  const sidebarStyle = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "3rem",
  };

  const userRole = roleOf(user);

  // Clients use the new web app; the privacy page stays readable here. Coaches and admins are unchanged.
  if (clientAppUrl && showsClientAppMoved({ appUrl: clientAppUrl, role: userRole, location })) {
    return <ClientAppMoved appUrl={clientAppUrl} />;
  }

  // Coaches and admins always get the capsule shell, whether or not a client is being viewed.
  if (userRole === 'admin' || userRole === 'coach') {
    return (
      <AppShell role={userRole}>
        <Router />
      </AppShell>
    );
  }

  // Authenticated layout with client sidebar (also used when coach views a client)
  return (
    <SidebarProvider style={sidebarStyle as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar />
        <div className="flex flex-col flex-1">
          <header className="flex items-center justify-between p-4 border-b sticky top-0 z-50 bg-background">
            <SidebarTrigger data-testid="button-sidebar-toggle" />
          </header>
          <main className="flex-1 overflow-auto p-4 md:p-8">
            <Router />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <ThemeProvider>
            <ProblemReports />
            <PageBoundary><AppContent /></PageBoundary>
            <Toaster />
          </ThemeProvider>
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
