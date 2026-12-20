import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, Legend } from 'recharts';
import { format, subDays } from 'date-fns';

const COLORS = ['hsl(25,90%,48%)', 'hsl(220,28%,40%)', 'hsl(25,60%,65%)', 'hsl(220,14%,60%)', 'hsl(150,55%,45%)'];
const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
const dateKey = value => String(value || '').slice(0, 10);

export default function Analytics() {
  const { data: products = [] } = useQuery({ queryKey: ['products'], queryFn: () => api.entities.Product.list() });
  const { data: ingredients = [] } = useQuery({ queryKey: ['ingredients'], queryFn: () => api.entities.Ingredient.list() });
  const { data: productionOrders = [] } = useQuery({ queryKey: ['production_orders'], queryFn: () => api.entities.ProductionOrder.list() });
  const { data: purchaseOrders = [] } = useQuery({ queryKey: ['purchase_orders'], queryFn: () => api.entities.PurchaseOrder.list() });
  const { data: sales = [] } = useQuery({ queryKey: ['sales'], queryFn: () => api.entities.SaleTransaction.list('-transaction_date', 1000) });

  const now = new Date();
  const todayKey = format(now, 'yyyy-MM-dd');
  const monthStart = format(subDays(now, 29), 'yyyy-MM-dd');
  const recentSales = sales.filter(sale => dateKey(sale.transaction_date) >= monthStart && dateKey(sale.transaction_date) <= todayKey);
  const recentRevenue = recentSales.reduce((sum, sale) => sum + Number(sale.total_amount || 0), 0);
  const productionByStatus = ['draft', 'scheduled', 'in_progress', 'completed', 'cancelled'].map(status => ({
    name: status.replace('_', ' '), value: productionOrders.filter(order => order.status === status).length,
  })).filter(row => row.value > 0);
  const poByStatus = ['draft', 'submitted', 'confirmed', 'partially_received', 'received', 'cancelled'].map(status => ({
    name: status.replace('_', ' '), value: purchaseOrders.filter(order => order.status === status).length,
  })).filter(row => row.value > 0);

  const weeklyProduction = Array.from({ length: 7 }, (_, index) => {
    const day = subDays(now, 6 - index);
    const key = format(day, 'yyyy-MM-dd');
    const rows = productionOrders.filter(order => dateKey(order.planned_date) === key);
    return {
      day: format(day, 'EEE'),
      planned: rows.reduce((sum, order) => sum + Number(order.planned_quantity || 0), 0),
      completed: rows.filter(order => order.status === 'completed').reduce((sum, order) => sum + Number(order.actual_quantity || 0), 0),
    };
  });
  const weeklySales = Array.from({ length: 7 }, (_, index) => {
    const day = subDays(now, 6 - index);
    const key = format(day, 'yyyy-MM-dd');
    const rows = sales.filter(sale => dateKey(sale.transaction_date) === key);
    return { day: format(day, 'EEE'), revenue: rows.reduce((sum, sale) => sum + Number(sale.total_amount || 0), 0) };
  });
  const wasteData = Array.from({ length: 4 }, (_, index) => {
    const start = subDays(now, 27 - index * 7);
    const end = subDays(now, 21 - index * 7);
    const completed = productionOrders.filter(order => order.status === 'completed' && order.actual_quantity != null && dateKey(order.planned_date) >= format(start, 'yyyy-MM-dd') && dateKey(order.planned_date) <= format(end, 'yyyy-MM-dd'));
    const actual = completed.reduce((sum, order) => sum + Number(order.actual_quantity || 0), 0);
    const waste = completed.reduce((sum, order) => sum + Number(order.waste_quantity || 0), 0);
    return { week: format(start, 'MMM d'), waste_pct: actual ? Number(((waste / actual) * 100).toFixed(2)) : null, hasData: completed.length > 0 };
  });
  const hasWasteData = wasteData.some(row => row.hasData);

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-sora font-bold">Analytics</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Performance metrics calculated from database records</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {[
          { label: 'Legacy POS Sales · Last 30 Days', value: php.format(recentRevenue) },
          { label: 'Legacy POS Transactions · Last 30 Days', value: recentSales.length },
          { label: 'Total Products', value: products.length },
          { label: 'Total Ingredients', value: ingredients.length },
          { label: 'Production Orders', value: productionOrders.length },
          { label: 'Purchase Orders', value: purchaseOrders.length },
        ].map(stat => <Card key={stat.label} className="border border-border"><CardContent className="p-4"><p className="text-2xl font-bold font-sora">{stat.value}</p><p className="text-xs text-muted-foreground mt-1">{stat.label}</p></CardContent></Card>)}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border border-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Legacy POS Sales Trend</CardTitle><p className="text-xs text-muted-foreground">POS transactions are not manual shift reports.</p></CardHeader>
          <CardContent>{sales.length ? <ResponsiveContainer width="100%" height={220}><BarChart data={weeklySales}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" /><XAxis dataKey="day" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip formatter={value => [php.format(Number(value) || 0), 'Sales']} /><Bar dataKey="revenue" fill="hsl(25,90%,48%)" name="Sales" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">No sales recorded for this period</div>}</CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Weekly Production Plan vs Actual</CardTitle></CardHeader>
          <CardContent>{productionOrders.length ? <ResponsiveContainer width="100%" height={220}><BarChart data={weeklyProduction}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" /><XAxis dataKey="day" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip /><Legend wrapperStyle={{ fontSize: '11px' }} /><Bar dataKey="planned" fill="hsl(220,14%,80%)" name="Planned quantity" radius={[3, 3, 0, 0]} /><Bar dataKey="completed" fill="hsl(25,90%,48%)" name="Actual completed" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer> : <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">No production orders yet</div>}</CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Production Orders by Status</CardTitle></CardHeader>
          <CardContent>{productionByStatus.length ? <ResponsiveContainer width="100%" height={220}><PieChart><Pie data={productionByStatus} cx="50%" cy="50%" outerRadius={80} dataKey="value" label={({ name, value }) => `${name}: ${value}`} labelLine={false}>{productionByStatus.map((row, index) => <Cell key={row.name} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer> : <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">No production orders yet</div>}</CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Recorded Production Waste Trend</CardTitle></CardHeader>
          <CardContent>{hasWasteData ? <ResponsiveContainer width="100%" height={220}><LineChart data={wasteData}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" /><XAxis dataKey="week" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} tickFormatter={value => `${value}%`} /><Tooltip formatter={value => [`${value}%`, 'Waste / actual output']} /><Line type="monotone" dataKey="waste_pct" connectNulls={false} stroke="hsl(25,90%,48%)" strokeWidth={2} dot={{ r: 4 }} /></LineChart></ResponsiveContainer> : <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">No completed production quantities recorded</div>}</CardContent>
        </Card>

        <Card className="border border-border lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Purchase Orders by Status</CardTitle></CardHeader>
          <CardContent>{poByStatus.length ? <div className="space-y-2 py-2">{poByStatus.map((item, index) => <div key={item.name} className="flex items-center gap-3"><div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: COLORS[index % COLORS.length] }} /><span className="text-xs flex-1 capitalize">{item.name}</span><div className="flex-1 h-2 bg-muted rounded-full overflow-hidden"><div className="h-full rounded-full" style={{ width: `${(item.value / purchaseOrders.length) * 100}%`, background: COLORS[index % COLORS.length] }} /></div><span className="text-xs font-semibold w-6 text-right">{item.value}</span></div>)}</div> : <div className="h-[180px] flex items-center justify-center text-muted-foreground text-sm">No purchase orders yet</div>}</CardContent>
        </Card>
      </div>
    </div>
  );
}
