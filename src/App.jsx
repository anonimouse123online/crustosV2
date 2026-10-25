import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import Layout from '@/components/Layout';
import Login from '@/pages/Login';

// Pages
import Dashboard from '@/pages/Dashboard';
import POS from '@/pages/POS';
import InventoryOverview from '@/pages/inventory/InventoryOverview';
import Ingredients from '@/pages/inventory/Ingredients';
import Products from '@/pages/inventory/Products';
import InventoryTransactions from '@/pages/inventory/InventoryTransactions';
import InventoryChecks from '@/pages/inventory/InventoryChecks';
import InventoryBreakdown from '@/pages/inventory/InventoryBreakdown';
import ProductionOrders from '@/pages/production/ProductionOrders';
import Recipes from '@/pages/production/Recipes';
import AISuggestions from '@/pages/production/AISuggestions';
import PurchaseOrders from '@/pages/purchasing/PurchaseOrders';
import Suppliers from '@/pages/purchasing/Suppliers';
import MRP from '@/pages/purchasing/MRP';
import Forecasting from '@/pages/Forecasting';
import Analytics from '@/pages/Analytics';
import Branches from '@/pages/Branches';
import Settings from '@/pages/Settings';

const AuthenticatedApp = () => {
  const { isLoadingAuth, isAuthenticated } = useAuth();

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
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/pos" element={<POS />} />
        <Route path="/inventory" element={<InventoryOverview />} />
        <Route path="/inventory/ingredients" element={<Ingredients />} />
        <Route path="/inventory/products" element={<Products />} />
        <Route path="/inventory/transactions" element={<InventoryTransactions />} />
        <Route path="/inventory/checks" element={<InventoryChecks />} />
        <Route path="/inventory/breakdown" element={<InventoryBreakdown />} />
        <Route path="/production" element={<ProductionOrders />} />
        <Route path="/production/recipes" element={<Recipes />} />
        <Route path="/production/ai-suggestions" element={<AISuggestions />} />
        <Route path="/purchasing" element={<PurchaseOrders />} />
        <Route path="/purchasing/suppliers" element={<Suppliers />} />
        <Route path="/purchasing/mrp" element={<MRP />} />
        <Route path="/forecasting" element={<Forecasting />} />
        <Route path="/analytics" element={<Analytics />} />
        <Route path="/branches" element={<Branches />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};

function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <AuthenticatedApp />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App