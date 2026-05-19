import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { AlertTriangle, Package, TrendingDown, CheckCircle } from 'lucide-react';

export default function InventoryOverview() {
  const { data: ingredients = [], isLoading } = useQuery({
    queryKey: ['ingredients'],
    queryFn: () => base44.entities.Ingredient.list(),
  });
  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: () => base44.entities.Product.list(),
  });

  const lowStock = ingredients.filter(i => i.current_stock <= (i.reorder_point || 0));
  const criticalStock = ingredients.filter(i => i.current_stock <= (i.safety_stock || 0));
  const healthyStock = ingredients.filter(i => i.current_stock > (i.reorder_point || 0));

  const getStockStatus = (ingredient) => {
    if (ingredient.current_stock <= (ingredient.safety_stock || 0)) return { label: 'Critical', color: 'bg-red-100 text-red-700 border-red-200' };
    if (ingredient.current_stock <= (ingredient.reorder_point || 0)) return { label: 'Low', color: 'bg-amber-100 text-amber-700 border-amber-200' };
    return { label: 'OK', color: 'bg-emerald-100 text-emerald-700 border-emerald-200' };
  };

  const getStockPct = (ingredient) => {
    const max = ingredient.max_stock || (ingredient.reorder_point || 1) * 3;
    return Math.min(100, (ingredient.current_stock / max) * 100);
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-xl font-sora font-bold">Inventory Overview</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Real-time stock levels across all items</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Ingredients', value: ingredients.length, icon: Package, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'Healthy Stock', value: healthyStock.length, icon: CheckCircle, color: 'text-emerald-600', bg: 'bg-emerald-50' },
          { label: 'Low Stock', value: lowStock.length, icon: TrendingDown, color: 'text-amber-600', bg: 'bg-amber-50' },
          { label: 'Critical', value: criticalStock.length, icon: AlertTriangle, color: 'text-red-600', bg: 'bg-red-50' },
        ].map(item => (
          <Card key={item.label} className="border border-border">
            <CardContent className="p-4 flex items-center gap-3">
              <div className={`w-10 h-10 ${item.bg} rounded-xl flex items-center justify-center`}>
                <item.icon className={`w-5 h-5 ${item.color}`} />
              </div>
              <div>
                <p className="text-2xl font-bold font-sora">{item.value}</p>
                <p className="text-xs text-muted-foreground">{item.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Ingredient Stock Table */}
      <Card className="border border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">Ingredient Stock Levels</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">{Array(5).fill(0).map((_, i) => <div key={i} className="h-12 bg-muted animate-pulse rounded-lg" />)}</div>
          ) : ingredients.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground py-8">No ingredients found. Add ingredients to track stock.</p>
          ) : (
            <div className="space-y-3">
              {ingredients.map(ingredient => {
                const status = getStockStatus(ingredient);
                const pct = getStockPct(ingredient);
                return (
                  <div key={ingredient.id} className="flex items-center gap-4 py-2 border-b border-border last:border-0">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{ingredient.name}</span>
                        <Badge variant="outline" className={`text-[10px] ${status.color}`}>{status.label}</Badge>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <Progress value={pct} className="h-1.5 flex-1" />
                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                          {ingredient.current_stock} / {ingredient.max_stock || 'N/A'} {ingredient.unit}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs text-muted-foreground">Reorder at</p>
                      <p className="text-xs font-medium">{ingredient.reorder_point || '—'} {ingredient.unit}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}