import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Sparkles, RefreshCw, CheckCircle, Info, TrendingUp, AlertTriangle } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { format, addDays } from 'date-fns';

export default function AISuggestions() {
  const [suggestions, setSuggestions] = useState([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [accepted, setAccepted] = useState([]);
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: products = [] } = useQuery({ queryKey: ['products'], queryFn: () => base44.entities.Product.filter({ status: 'active' }) });
  const { data: ingredients = [] } = useQuery({ queryKey: ['ingredients'], queryFn: () => base44.entities.Ingredient.list() });
  const { data: sales = [] } = useQuery({ queryKey: ['sales'], queryFn: () => base44.entities.SaleTransaction.list('-created_date', 50) });

  const createOrderMutation = useMutation({
    mutationFn: (suggestion) => base44.entities.ProductionOrder.create({
      product_id: suggestion.product_id,
      product_name: suggestion.product_name,
      planned_quantity: suggestion.suggested_qty,
      unit: suggestion.unit,
      planned_date: format(addDays(new Date(), 1), 'yyyy-MM-dd'),
      status: 'scheduled',
      ai_suggested: true,
      notes: `AI Suggested: ${suggestion.reasoning}`,
    }),
    onSuccess: () => {
      qc.invalidateQueries(['production_orders']);
      toast({ title: 'Production order created from AI suggestion' });
    },
  });

  const generateSuggestions = async () => {
    if (products.length === 0) {
      toast({ title: 'No products found', description: 'Add products first', variant: 'destructive' });
      return;
    }
    setIsGenerating(true);
    setSuggestions([]);
    setAccepted([]);

    const productList = products.slice(0, 8).map(p => ({
      name: p.name,
      id: p.id,
      unit: p.unit,
      category: p.category,
      safety_stock: p.safety_stock || 50,
      reorder_point: p.reorder_point || 100,
    }));

    const lowStock = ingredients
      .filter(i => i.current_stock <= (i.reorder_point || 0))
      .map(i => `${i.name} (${i.current_stock}/${i.reorder_point} ${i.unit})`);

    const today = new Date();
    const dayName = format(today, 'EEEE');

    const prompt = `You are an AI production planner for a bakery called Panaderia.

Today is ${format(today, 'MMMM d, yyyy')} (${dayName}).

Products in catalog:
${productList.map(p => `- ${p.name} (${p.category}, unit: ${p.unit}, safety_stock: ${p.safety_stock})`).join('\n')}

Low stock ingredients: ${lowStock.length > 0 ? lowStock.join(', ') : 'None'}

Based on typical bakery demand patterns (day-of-week, safety stock requirements, shelf life), suggest production quantities for tomorrow for the top products. Consider:
1. Day-of-week demand (weekends are typically 30-50% higher)
2. Safety stock buffer
3. Bread categories sell faster than cakes/pastries
4. Give a confidence percentage (0-100)

Return suggestions for 5-6 products.`;

    const result = await base44.integrations.Core.InvokeLLM({
      prompt,
      response_json_schema: {
        type: 'object',
        properties: {
          suggestions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                product_name: { type: 'string' },
                suggested_qty: { type: 'number' },
                confidence: { type: 'number' },
                reasoning: { type: 'string' },
                priority: { type: 'string', enum: ['high', 'medium', 'low'] },
                current_stock_estimate: { type: 'number' },
                forecast_demand: { type: 'number' },
              }
            }
          },
          overall_insight: { type: 'string' }
        }
      }
    });

    const enriched = (result.suggestions || []).map(s => {
      const p = productList.find(p => p.name === s.product_name) || productList[0];
      return { ...s, product_id: p?.id, unit: p?.unit || 'pcs' };
    });

    setSuggestions(enriched);
    setIsGenerating(false);
    if (result.overall_insight) {
      toast({ title: 'AI Analysis Complete', description: result.overall_insight });
    }
  };

  const acceptSuggestion = async (suggestion, idx) => {
    await createOrderMutation.mutateAsync(suggestion);
    setAccepted(prev => [...prev, idx]);
  };

  const priorityColors = { high: 'bg-red-100 text-red-700 border-red-200', medium: 'bg-amber-100 text-amber-700 border-amber-200', low: 'bg-blue-100 text-blue-700 border-blue-200' };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" /> AI Production Suggestions
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">AI-driven production planning based on demand forecasts and inventory</p>
        </div>
        <Button onClick={generateSuggestions} disabled={isGenerating}>
          {isGenerating ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Analyzing...</> : <><Sparkles className="w-4 h-4 mr-2" />Generate Suggestions</>}
        </Button>
      </div>

      {/* Info Banner */}
      <Card className="border border-primary/20 bg-primary/5">
        <CardContent className="p-4 flex items-start gap-3">
          <Info className="w-4 h-4 text-primary mt-0.5 shrink-0" />
          <div className="text-xs text-foreground">
            <p className="font-semibold mb-1">How AI Suggestions Work</p>
            <p className="text-muted-foreground">The AI analyzes your product catalog, current inventory levels, day-of-week patterns, and safety stock requirements to recommend optimal production quantities for tomorrow. Click "Accept" to automatically create a production order.</p>
          </div>
        </CardContent>
      </Card>

      {isGenerating && (
        <div className="flex flex-col items-center justify-center py-16 space-y-4">
          <div className="relative">
            <div className="w-16 h-16 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
            <Sparkles className="w-6 h-6 text-primary absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          </div>
          <p className="text-sm font-medium text-muted-foreground">Analyzing demand patterns and inventory...</p>
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Production Recommendations for {format(addDays(new Date(), 1), 'MMMM d, yyyy')}</h2>
            <Badge variant="outline" className="text-xs">{suggestions.length} suggestions</Badge>
          </div>

          {suggestions.map((s, idx) => (
            <Card key={idx} className={`border ${accepted.includes(idx) ? 'border-emerald-200 bg-emerald-50/50' : 'border-border'} transition-all`}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-semibold text-sm">{s.product_name}</p>
                      <Badge variant="outline" className={`text-[10px] ${priorityColors[s.priority]}`}>{s.priority} priority</Badge>
                      {accepted.includes(idx) && <Badge className="text-[10px] bg-emerald-600">Accepted</Badge>}
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-2 text-xs">
                      <div>
                        <p className="text-muted-foreground">Suggested Qty</p>
                        <p className="font-bold text-primary text-base">{s.suggested_qty} <span className="text-xs font-normal text-muted-foreground">{s.unit}</span></p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Forecast Demand</p>
                        <p className="font-semibold">{s.forecast_demand || '—'} {s.unit}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Confidence</p>
                        <div className="flex items-center gap-1.5">
                          <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden">
                            <div className="h-full bg-primary rounded-full" style={{ width: `${s.confidence}%` }} />
                          </div>
                          <span className="font-medium">{s.confidence}%</span>
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-2 italic">{s.reasoning}</p>
                  </div>
                  <div className="shrink-0">
                    {accepted.includes(idx) ? (
                      <div className="flex items-center gap-1.5 text-emerald-700 text-xs font-medium">
                        <CheckCircle className="w-4 h-4" /> Order Created
                      </div>
                    ) : (
                      <Button size="sm" onClick={() => acceptSuggestion(s, idx)} disabled={createOrderMutation.isPending}>
                        Accept
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}

          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => {
              const unaccepted = suggestions.filter((_, i) => !accepted.includes(i));
              unaccepted.forEach((s, i) => acceptSuggestion(s, suggestions.indexOf(s)));
            }}>
              Accept All Remaining
            </Button>
          </div>
        </div>
      )}

      {suggestions.length === 0 && !isGenerating && (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
          <Sparkles className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm font-medium">No suggestions yet</p>
          <p className="text-xs mt-1">Click "Generate Suggestions" to get AI-powered production recommendations</p>
        </div>
      )}
    </div>
  );
}