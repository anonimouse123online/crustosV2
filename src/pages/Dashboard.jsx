import { Navigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import BranchDashboard from '@/pages/BranchDashboard';

export default function Dashboard() {
  const { user } = useAuth();
  if (['admin','owner','manager'].includes(user?.role)) return user?.operational_branch_id ? <BranchDashboard branchId={user.operational_branch_id} /> : <div role="alert" className="p-6 text-sm">This account has no valid operational bakery assignment. Ask an administrator to configure the account.</div>;
  if (user?.role === 'production_staff') return <Navigate to="/production/recipes" replace />;
  if (user?.role === 'cashier') return <Navigate to="/pos" replace />;
  return <BranchDashboard />;
}
