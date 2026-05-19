import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, Legend } from 'recharts';

const COLORS = ['hsl(25,90%,48%)', 'hsl(220,28%,40%)', 'hsl(25,60%,65%)', 'hsl(220,14%,60%)'];

const weeklyProduction = [
  { day: 'Mon', completed: 12, planned: 15 },
  { day: 'Tue', completed: 14, planned: 14 },
  { day: 'Wed', completed: 10, planned: 13 },
  { day: 'Thu', completed: 16, planned: 16 },
  { day: 'Fri', completed: 18, planned: 18 },
  { day: 'Sat', completed: 22, planned: 20 },
  { day: 'Sun', completed: 20, planned: 20 },
];

const wasteData = [
  { week: 'W1', waste_pct: 4.2 },
  { week: 'W2', waste_pct: 3.8 },
  { week: 'W3', waste_pct: 5.1 },
  { week: 'W4', waste_pct: 3.2 },
];

export default function Analytics() {
  const { data: products = [] } = useQuery({ queryKey: ['products'], queryFn: () => base44.entities.Product.list() });
  const { data: ingredients = [] } = useQuery({ queryKey: ['ingredients'], queryFn: () => base44.entities.Ingredient.list() });
  const { data: productionOrders = [] } = useQuery({ queryKey: ['production_orders'], queryFn: () => base44.entities.ProductionOrder.list() });
  const { data: purchaseOrders = [] } = useQuery({ queryKey: ['purchase_orders'], queryFn: () => base44.entities.PurchaseOrder.list() });

  const productionByStatus = ['draft', 'scheduled', 'in_progress', 'completed', 'cancelled'].map(status => ({
    name: status.replace('_', ' '),
    value: productionOrders.filter(o => o.status === status).length,
  })).filter(d => d.value > 0);

  const poByStatus = ['draft', 'submitted', 'confirmed', 'received', 'cancelled'].map(status => ({
    name: status,
    value: purchaseOrders.filter(o => o.status === status).length,
  })).filter(d => d.value > 0);

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-sora font-bold">Analytics</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Business performance overview</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Products', value: products.length },
          { label: 'Total Ingredients', value: ingredients.length },
          { label: 'Production Orders', value: productionOrders.length },
          { label: 'Purchase Orders', value: purchaseOrders.length },
        ].map(stat => (
          <Card key={stat.label} className="border border-border">
            <CardContent className="p-4">
              <p className="text-3xl font-bold font-sora">{stat.value}</p>
              <p className="text-xs text-muted-foreground mt-1">{stat.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border border-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Weekly Production Efficiency</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={weeklyProduction}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="planned" fill="hsl(220,14%,80%)" name="Planned" radius={[3, 3, 0, 0]} />
                <Bar dataKey="completed" fill="hsl(25,90%,48%)" name="Completed" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Production Orders by Status</CardTitle></CardHeader>
          <CardContent>
            {productionByStatus.length > 0 ? (
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={productionByStatus} cx="50%" cy="50%" outerRadius={80} dataKey="value" label={({ name, value }) => `${name}: ${value}`} labelLine={false}>
                    {productionByStatus.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-[220px] flex items-center justify-center text-muted-foreground text-sm">No production orders yet</div>
            )}
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Waste % Trend</CardTitle></CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={wasteData}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} tickFormatter={v => `${v}%`} />
                <Tooltip formatter={v => [`${v}%`, 'Waste']} />
                <Line type="monotone" dataKey="waste_pct" stroke="hsl(25,90%,48%)" strokeWidth={2} dot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">Purchase Orders by Status</CardTitle></CardHeader>
          <CardContent>
            {poByStatus.length > 0 ? (
              <div className="space-y-2 py-2">
                {poByStatus.map((item, i) => (
                  <div key={item.name} className="flex items-center gap-3">
                    <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: COLORS[i % COLORS.length] }} />
                    <span className="text-xs flex-1 capitalize">{item.name}</span>
                    <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${(item.value / purchaseOrders.length) * 100}%`, background: COLORS[i % COLORS.length] }} />
                    </div>
                    <span className="text-xs font-semibold w-6 text-right">{item.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="h-[180px] flex items-center justify-center text-muted-foreground text-sm">No purchase orders yet</div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}