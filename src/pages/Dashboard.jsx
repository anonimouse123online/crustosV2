import { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { TrendingUp, TrendingDown, ShoppingCart, Package, Factory, AlertTriangle, ArrowUpRight, DollarSign, Percent, Clock } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell } from 'recharts';
import { format } from 'date-fns';

const COLORS = ['hsl(25,90%,48%)', 'hsl(220,14%,60%)', 'hsl(25,90%,70%)', 'hsl(220,28%,40%)'];

const salesData = [
  { day: 'Mon', sales: 12400, orders: 84 },
  { day: 'Tue', sales: 15200, orders: 102 },
  { day: 'Wed', sales: 11800, orders: 78 },
  { day: 'Thu', sales: 18600, orders: 125 },
  { day: 'Fri', sales: 22100, orders: 148 },
  { day: 'Sat', sales: 28400, orders: 190 },
  { day: 'Sun', sales: 24200, orders: 162 },
];

const categoryData = [
  { name: 'Bread', value: 45 },
  { name: 'Pastry', value: 28 },
  { name: 'Cake', value: 18 },
  { name: 'Beverage', value: 9 },
];

const StatCard = ({ title, value, change, icon: Icon, trend, sub }) => (
  <Card className="relative overflow-hidden border border-border">
    <CardContent className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">{title}</p>
          <p className="text-2xl font-bold font-sora text-foreground mt-1">{value}</p>
          {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
        </div>
        <div className="w-10 h-10 bg-primary/10 rounded-xl flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5 text-primary" />
        </div>
      </div>
      {change !== undefined && (
        <div className={`flex items-center gap-1 mt-3 text-xs font-medium ${trend === 'up' ? 'text-emerald-600' : 'text-destructive'}`}>
          {trend === 'up' ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          {change}% vs yesterday
        </div>
      )}
    </CardContent>
  </Card>
);

export default function Dashboard() {
  const { data: products = [] } = useQuery({ queryKey: ['products'], queryFn: () => base44.entities.Product.list() });
  const { data: ingredients = [] } = useQuery({ queryKey: ['ingredients'], queryFn: () => base44.entities.Ingredient.list() });
  const { data: productionOrders = [] } = useQuery({ queryKey: ['production_orders'], queryFn: () => base44.entities.ProductionOrder.list() });
  const { data: purchaseOrders = [] } = useQuery({ queryKey: ['purchase_orders'], queryFn: () => base44.entities.PurchaseOrder.list() });

  const lowStockIngredients = ingredients.filter(i => i.current_stock <= (i.reorder_point || 0));
  const activeProduction = productionOrders.filter(o => o.status === 'in_progress').length;
  const pendingPOs = purchaseOrders.filter(o => o.status === 'submitted' || o.status === 'confirmed').length;

  const alerts = [
    ...lowStockIngredients.slice(0, 3).map(i => ({
      type: 'warning', message: `Low stock: ${i.name} (${i.current_stock} ${i.unit})`, time: 'Now'
    })),
    activeProduction > 0 && { type: 'info', message: `${activeProduction} production order(s) in progress`, time: '5m ago' },
    pendingPOs > 0 && { type: 'info', message: `${pendingPOs} purchase order(s) pending delivery`, time: '1h ago' },
  ].filter(Boolean);

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold text-foreground">Executive Dashboard</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{format(new Date(), 'EEEE, MMMM d yyyy')}</p>
        </div>
        <Badge variant="outline" className="text-emerald-600 border-emerald-200 bg-emerald-50 text-xs">
          All Systems Operational
        </Badge>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard title="Today's Sales" value="₱24,180" change={8.2} trend="up" icon={DollarSign} sub="162 transactions" />
        <StatCard title="Gross Margin" value="62.4%" change={1.1} trend="up" icon={Percent} sub="vs 61.3% yesterday" />
        <StatCard title="Active Production" value={`${activeProduction || 0}`} icon={Factory} sub="orders in progress" />
        <StatCard title="Low Stock Alerts" value={`${lowStockIngredients.length}`} icon={AlertTriangle} sub="ingredients below reorder" trend={lowStockIngredients.length > 0 ? 'down' : 'up'} change={0} />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card className="lg:col-span-2 border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Weekly Sales Trend</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={salesData}>
                <defs>
                  <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(25,90%,48%)" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="hsl(25,90%,48%)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `₱${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={(v) => [`₱${v.toLocaleString()}`, 'Sales']} />
                <Area type="monotone" dataKey="sales" stroke="hsl(25,90%,48%)" strokeWidth={2} fill="url(#salesGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Sales by Category</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={140}>
              <PieChart>
                <Pie data={categoryData} cx="50%" cy="50%" innerRadius={45} outerRadius={65} dataKey="value">
                  {categoryData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                </Pie>
                <Tooltip formatter={(v) => [`${v}%`, '']} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-1.5 mt-2">
              {categoryData.map((item, i) => (
                <div key={item.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full" style={{ background: COLORS[i] }} />
                    <span className="text-muted-foreground">{item.name}</span>
                  </div>
                  <span className="font-medium">{item.value}%</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Alerts */}
        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" /> System Alerts
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {alerts.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">No active alerts</p>
            ) : alerts.map((alert, i) => (
              <div key={i} className={`flex items-start gap-3 p-3 rounded-lg text-xs ${alert.type === 'warning' ? 'bg-amber-50 border border-amber-100' : 'bg-blue-50 border border-blue-100'}`}>
                <div className={`w-1.5 h-1.5 rounded-full mt-1 shrink-0 ${alert.type === 'warning' ? 'bg-amber-500' : 'bg-blue-500'}`} />
                <div className="flex-1">
                  <p className={alert.type === 'warning' ? 'text-amber-800' : 'text-blue-800'}>{alert.message}</p>
                </div>
                <span className="text-muted-foreground shrink-0">{alert.time}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Quick Stats */}
        <Card className="border border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Module Overview</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { label: 'Products in Catalog', value: products.length, icon: ShoppingCart },
              { label: 'Ingredients Tracked', value: ingredients.length, icon: Package },
              { label: 'Production Orders (Total)', value: productionOrders.length, icon: Factory },
              { label: 'Purchase Orders (Total)', value: purchaseOrders.length, icon: ArrowUpRight },
            ].map(item => (
              <div key={item.label} className="flex items-center justify-between py-1 border-b border-border last:border-0">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <item.icon className="w-3.5 h-3.5" />
                  {item.label}
                </div>
                <span className="text-sm font-semibold">{item.value}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}