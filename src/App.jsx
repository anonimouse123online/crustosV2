import { useEffect, useMemo } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { createAccountQueryClient } from '@/lib/query-client';
import { BrowserRouter as Router, Route, Routes, useLocation, Link, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import Layout from '@/components/Layout';
import AppErrorBoundary from '@/components/AppErrorBoundary';
import Login from '@/pages/Login';

// Pages
import Dashboard from '@/pages/Dashboard';
import GlobalDashboard from '@/pages/GlobalDashboard';
import POS from '@/pages/POS';
import InventoryOverview from '@/pages/inventory/InventoryOverview';
import Ingredients from '@/pages/inventory/Ingredients';
import Products from '@/pages/inventory/Products';
import InventoryTransactions from '@/pages/inventory/InventoryTransactions';
import InventoryChecks from '@/pages/inventory/InventoryChecks';
import InventoryBreakdown from '@/pages/inventory/InventoryBreakdown';
import Recipes from '@/pages/production/Recipes';
import AISuggestions from '@/pages/production/AISuggestions';
import PurchaseOrders from '@/pages/purchasing/PurchaseOrders';
import Suppliers from '@/pages/purchasing/Suppliers';
import MRP from '@/pages/purchasing/MRP';
import Forecasting from '@/pages/Forecasting';
import Analytics from '@/pages/Analytics';
import Branches from '@/pages/Branches';
import Settings from '@/pages/Settings';
import BranchDashboard from '@/pages/BranchDashboard';
import ActivateAccount from '@/pages/ActivateAccount';
import ShiftReports from '@/pages/ShiftReports';
import ShiftReportForm from '@/pages/ShiftReportForm';
import ShiftReportDetail from '@/pages/ShiftReportDetail';
import Attendance from '@/pages/Attendance';

const AuthenticatedApp = () => {
  const { user, isLoadingAuth, isAuthenticated } = useAuth();
  const location = useLocation();
  const queryClient = useMemo(() => createAccountQueryClient(), [user?.id, user?.role, user?.branch_id]);
  useEffect(() => () => { queryClient.clear(); }, [queryClient]);

  if (location.pathname === '/activate') return <ActivateAccount />;

  if (isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
          <p className="text-sm text-muted-foreground font-medium">Loading Panaderia...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  return (
    <QueryClientProvider client={queryClient}>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/global" element={<RoleGate roles={['admin']}><GlobalDashboard /></RoleGate>} />
        <Route path="/pos" element={<RoleGate roles={['admin','manager','cashier','owner']}><POS /></RoleGate>} />
        <Route path="/inventory" element={<RoleGate roles={['admin','manager','owner']}><InventoryOverview /></RoleGate>} />
        <Route path="/inventory/ingredients" element={<RoleGate roles={['admin','manager','owner','production_staff']}><Ingredients /></RoleGate>} />
        <Route path="/inventory/products" element={<RoleGate roles={['admin','manager','owner']}><Products /></RoleGate>} />
        <Route path="/inventory/transactions" element={<RoleGate roles={['admin','manager','owner']}><InventoryTransactions /></RoleGate>} />
        <Route path="/inventory/checks" element={<RoleGate roles={['admin','manager','owner']}><AppErrorBoundary><InventoryChecks /></AppErrorBoundary></RoleGate>} />
        <Route path="/inventory/breakdown" element={<RoleGate roles={['admin','manager','owner']}><InventoryBreakdown /></RoleGate>} />
        <Route path="/production" element={<Navigate to="/production/recipes" replace />} />
        <Route path="/production/recipes" element={<RoleGate roles={['admin','manager','owner','production_staff']}><Recipes /></RoleGate>} />
        <Route path="/production/ai-suggestions" element={<RoleGate roles={['admin','manager','owner']}><AISuggestions /></RoleGate>} />
        <Route path="/purchasing" element={<RoleGate roles={['admin','manager','owner']}><PurchaseOrders /></RoleGate>} />
        <Route path="/purchasing/suppliers" element={<RoleGate roles={['admin','manager','owner']}><Suppliers /></RoleGate>} />
        <Route path="/purchasing/mrp" element={<RoleGate roles={['admin','manager','owner']}><MRP /></RoleGate>} />
        <Route path="/forecasting" element={<RoleGate roles={['admin','manager','owner']}><Forecasting /></RoleGate>} />
        <Route path="/analytics" element={<RoleGate roles={['admin','manager','owner']}><Analytics /></RoleGate>} />
        <Route path="/shift-reports" element={<RoleGate roles={['admin','owner','manager','cashier','production_staff']}><ShiftReports /></RoleGate>} />
        <Route path="/shift-reports/mine" element={<RoleGate roles={['admin','owner','manager','cashier','production_staff']}><ShiftReports /></RoleGate>} />
        <Route path="/shift-reports/review" element={<RoleGate roles={['admin','owner']}><ShiftReports /></RoleGate>} />
        <Route path="/shift-reports/new" element={<RoleGate roles={['admin','owner','manager','cashier','production_staff']}><ShiftReportForm /></RoleGate>} />
        <Route path="/shift-reports/:id/edit" element={<RoleGate roles={['admin','owner','manager','cashier','production_staff']}><ShiftReportForm /></RoleGate>} />
        <Route path="/shift-reports/:id" element={<RoleGate roles={['admin','owner','manager','cashier','production_staff']}><ShiftReportDetail /></RoleGate>} />
        <Route path="/attendance" element={<RoleGate roles={['admin','owner','cashier']}><Attendance /></RoleGate>} />
        <Route path="/branches" element={<RoleGate roles={['admin']}><Branches /></RoleGate>} />
        <Route path="/branches/:branchId/dashboard" element={<RoleGate roles={['admin']}><BranchDashboard /></RoleGate>} />
        <Route path="/settings" element={<RoleGate roles={['admin','owner']}><Settings /></RoleGate>} />
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
    </QueryClientProvider>
  );
};

function RoleGate({ roles, children }) {
  const { user } = useAuth();
  if (roles.includes(user?.role)) return children;
  return (
    <div className="mx-auto flex min-h-full max-w-xl flex-col items-center justify-center gap-3 p-8 text-center">
      <h1 className="text-xl font-sora font-bold">Access restricted</h1>
      <p className="text-sm text-muted-foreground">Your account does not have permission to open this page.</p>
      <Link className="text-sm font-medium text-primary underline-offset-4 hover:underline" to="/">Return to your dashboard</Link>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <Router>
          <AppErrorBoundary>
            <AuthenticatedApp />
          </AppErrorBoundary>
      </Router>
        <Toaster />
    </AuthProvider>
  )
}

export default App
