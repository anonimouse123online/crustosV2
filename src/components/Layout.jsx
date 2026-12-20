import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { useState } from 'react';
import {
  LayoutDashboard, ShoppingCart, Package, Factory,
  ShoppingBag, TrendingUp, BarChart3, ChevronLeft, ChevronRight,
  Croissant, Bell, ChevronDown, Store, Settings, LogOut, ClipboardList, Globe2
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { ROLE_LABELS } from '@/lib/settings';
import { useSettings } from '@/hooks/useSettings';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { getVisibleNavItems } from '@/lib/navigation';

const navItems = [
  { label: 'Dashboard', icon: LayoutDashboard, path: '/' },
  { label: 'Global Dashboard', icon: Globe2, path: '/global' },
  { label: 'Point of Sale', icon: ShoppingCart, path: '/pos' },
  { label: 'Shift Reports', icon: ClipboardList, path: '/shift-reports' },
  {
    label: 'Inventory', icon: Package, path: '/inventory',
    children: [
      { label: 'Stock Overview', path: '/inventory' },
      { label: 'Ingredients', path: '/inventory/ingredients' },
      { label: 'Products', path: '/inventory/products' },
      { label: 'Transactions', path: '/inventory/transactions' },
      { label: 'Daily Check', path: '/inventory/checks' },
      { label: 'Breakdown', path: '/inventory/breakdown' },
    ]
  },
  {
    label: 'Production', icon: Factory, path: '/production',
    children: [
      { label: 'Production Orders', path: '/production' },
      { label: 'Recipes & BOM', path: '/production/recipes' },
      { label: 'AI Suggestions', path: '/production/ai-suggestions' },
    ]
  },
  {
    label: 'Purchasing', icon: ShoppingBag, path: '/purchasing',
    children: [
      { label: 'Purchase Orders', path: '/purchasing' },
      { label: 'Suppliers', path: '/purchasing/suppliers' },
      { label: 'MRP Engine', path: '/purchasing/mrp' },
    ]
  },
  { label: 'Forecasting', icon: TrendingUp, path: '/forecasting' },
  { label: 'Analytics', icon: BarChart3, path: '/analytics' },
  { label: 'Branches', icon: Store, path: '/branches' },
  { label: 'Settings', icon: Settings, path: '/settings' },
];

export default function Layout() {
  const [collapsed, setCollapsed] = useState(() => window.matchMedia('(max-width: 639px)').matches);
  const [openGroups, setOpenGroups] = useState({ Inventory: true, Production: true, Purchasing: true });
  const { user, logout } = useAuth();
  const location = useLocation();
  const { data: permittedBranches = [] } = useQuery({ queryKey: ['authorized-branches'], queryFn: () => api.entities.Branch.list('name', 500), enabled: user?.role === 'admin' && location.pathname.startsWith('/branches/') });
  const branchDashboardPath = location.pathname.match(/^\/branches\/([^/]+)\/dashboard$/);
  const viewedBranchId = branchDashboardPath ? decodeURIComponent(branchDashboardPath[1]) : '';
  const headerBranchId = viewedBranchId;
  const currentBranch = permittedBranches.find(branch => branch.id === headerBranchId);
  const { settings } = useSettings();
  const { data: health } = useQuery({ queryKey: ['api-health'], queryFn: api.health, refetchInterval: 30000, retry: 1 });
  const companyName = settings?.company_name || 'Panaderia';
  const isDemoData = health?.demoData === true;
  const visibleNavItems = getVisibleNavItems(navItems, user?.role);

  const toggleGroup = (label) => setOpenGroups(prev => ({ ...prev, [label]: !prev[label] }));

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Sidebar */}
      <aside className={`bg-sidebar flex shrink-0 flex-col border-r border-sidebar-border transition-[width] duration-200 motion-reduce:transition-none ${collapsed ? 'w-16' : 'w-60'}`}>
        {/* Logo */}
        <div className="flex items-center gap-3 px-4 py-5 border-b border-sidebar-border">
          <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center shrink-0">
            <Croissant className="w-4 h-4 text-white" />
          </div>
          {!collapsed && (
            <div>
              <span className="font-sora font-bold text-white text-sm tracking-wide">Panaderia</span>
              <p className="text-sidebar-foreground text-xs opacity-60">ERP System</p>
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
            const isOpen = openGroups[item.label];

            if (item.children) {
              return (
                <div key={item.label}>
                  <button
                    onClick={() => !collapsed && toggleGroup(item.label)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors
                      ${isActive ? 'bg-primary text-primary-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'}`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed && (
                      <>
                        <span className="flex-1 text-left">{item.label}</span>
                        <ChevronDown className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                      </>
                    )}
                  </button>
                  {!collapsed && isOpen && (
                    <div className="ml-4 mt-0.5 space-y-0.5 border-l border-sidebar-border pl-3">
                      {item.children.map(child => (
                        <NavLink
                          key={child.path}
                          to={child.path}
                          end={child.path === item.path}
                          className={({ isActive }) =>
                            `block px-3 py-1.5 rounded-md text-xs transition-colors ${isActive
                              ? 'bg-primary text-primary-foreground font-medium'
                              : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'}`
                          }
                        >
                          {child.label}
                        </NavLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.label === 'Dashboard' || item.path === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${isActive
                    ? 'bg-primary text-primary-foreground font-medium'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'}`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {/* Collapse toggle */}
        <div className="p-3 border-t border-sidebar-border">
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="w-full flex items-center justify-center p-2 rounded-lg text-sidebar-foreground hover:bg-sidebar-accent transition-colors"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Topbar */}
        <header className="h-14 bg-card border-b border-border flex items-center justify-between gap-3 px-3 sm:px-4 md:px-6 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-sora font-semibold text-foreground text-sm">
                {companyName.replace(' — DEMO DATA', '')} ERP
              </h1>
              {isDemoData && <Badge variant="outline" className="border-amber-300 bg-amber-50 text-[10px] text-amber-800">Demo Data</Badge>}
            </div>
          </div>
          <div className="flex items-center gap-3">
            {currentBranch && <span className="hidden max-w-[150px] truncate text-xs text-muted-foreground lg:inline">Viewing {currentBranch.name}</span>}
            {!currentBranch && user?.operational_branch_name && <span className="hidden max-w-[150px] truncate text-xs text-muted-foreground lg:inline">{user.operational_branch_name}</span>}
            <Button variant="ghost" size="icon" className="relative" aria-label="Notifications" title="Notifications">
              <Bell className="w-4 h-4" />
            </Button>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <div className="w-7 h-7 bg-primary/10 text-primary rounded-full flex items-center justify-center font-semibold text-xs">
                {(user?.full_name || user?.username || 'U').charAt(0).toUpperCase()}
              </div>
              <div className="hidden sm:block leading-tight">
                <p className="text-foreground font-medium text-xs">{user?.full_name || user?.username}</p>
                <p className="text-[10px] text-muted-foreground">{ROLE_LABELS[user?.role] || 'Staff'}</p>
              </div>
            </div>
            <Button variant="ghost" size="icon" onClick={logout} title="Sign out">
              <LogOut className="w-4 h-4" />
            </Button>
          </div>
        </header>

        {/* Page content */}
        <main className="erp-content flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
