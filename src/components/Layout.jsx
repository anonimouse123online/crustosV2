import { Outlet, NavLink, useLocation } from 'react-router-dom';
import { useState } from 'react';
import {
  LayoutDashboard, ShoppingCart, Package, UtensilsCrossed, Factory,
  ShoppingBag, TrendingUp, BarChart3, ChevronLeft, ChevronRight,
  Croissant, Bell, ChevronDown, Store, Settings, LogOut
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/AuthContext';
import { ROLE_LABELS } from '@/lib/settings';

const navItems = [
  { label: 'Dashboard', icon: LayoutDashboard, path: '/' },
  { label: 'Point of Sale', icon: ShoppingCart, path: '/pos' },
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
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState({ Inventory: true, Production: true, Purchasing: true });
  const location = useLocation();
  const { user, logout } = useAuth();

  const toggleGroup = (label) => setOpenGroups(prev => ({ ...prev, [label]: !prev[label] }));

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Sidebar */}
      <aside className={`bg-sidebar flex flex-col transition-all duration-300 ${collapsed ? 'w-16' : 'w-60'} shrink-0`}>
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
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
            const isOpen = openGroups[item.label];

            if (item.children) {
              return (
                <div key={item.label}>
                  <button
                    onClick={() => !collapsed && toggleGroup(item.label)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors
                      ${isActive ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'}`}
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
                end={item.path === '/'}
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
        <header className="h-14 bg-card border-b border-border flex items-center justify-between px-6 shrink-0">
          <div>
            <h1 className="font-sora font-semibold text-foreground text-sm">
              Panaderia ERP
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="relative">
              <Bell className="w-4 h-4" />
              <Badge className="absolute -top-1 -right-1 h-4 w-4 p-0 flex items-center justify-center text-[10px] bg-primary">3</Badge>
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
        <main className="flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}