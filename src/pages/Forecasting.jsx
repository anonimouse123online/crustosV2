import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sparkles, RefreshCw, TrendingUp } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { useToast } from '@/components/ui/use-toast';
import { format, addDays } from 'date-fns';

export default function Forecasting() {
  const [forecasts, setForecasts] = useState([]);
  const [isForecasting, setIsForecasting] = useState(false);
  const [horizon, setHorizon] = useState('7');
  const { toast } = useToast();

  const { data: products = [] } = useQuery({ queryKey: ['products'], queryFn: () => base44.entities.Product.filter({ status: 'active' }) });
  const { data: sales = [] } = useQuery({ queryKey: ['sales'], queryFn: () => base44.entities.SaleTransaction.list('-created_date', 100) });

  const runForecast = async () => {
    setIsForecasting(true);
    const productList = products.slice(0, 6).map(p => p.name);
    const today = new Date();

    const prompt = `You are a demand forecasting engine for a multi-branch bakery called Panaderia.

Products to forecast: ${productList.join(', ')}
Forecast horizon: ${horizon} days starting from ${format(addDays(today, 1), 'yyyy-MM-dd')}
Today: ${format(today, 'EEEE, MMMM d yyyy')}

Generate daily demand forecasts for each product using:
- Day-of-week patterns (weekends ~40% higher than weekdays)
- Typical bakery seasonality
- Confidence levels based on forecast distance

Provide realistic quantities based on typical Philippine bakery operations (pandesal: 800-2000/day, specialty bread: 200-600/day).`;

    const result = await base44.integrations.Core.InvokeLLM({
      prompt,
      response_json_schema: {
        type: 'object',
        properties: {
          forecasts: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                date: { type: 'string' },
                day_name: { type: 'string' },
                items: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      product_name: { type: 'string' },
                      forecast_qty: { type: 'number' },
                      confidence: { type: 'number' },
                      lower_bound: { type: 'number' },
                      upper_bound: { type: 'number' },
                    }
                  }
                }
              }
            }
          },
          insights: { type: 'array', items: { type: 'string' } }
        }
      }
    });

    setForecasts(result.forecasts || []);
    setIsForecasting(false);
    if (result.insights?.length) toast({ title: 'Forecast Ready', description: result.insights[0] });
  };

  // Build chart data
  const chartData = forecasts.map(f => {
    const row = { date: f.day_name || f.date };
    (f.items || []).forEach(item => { row[item.product_name] = item.forecast_qty; });
    return row;
  });

  const productNames = forecasts[0]?.items?.map(i => i.product_name) || [];
  const COLORS = ['hsl(25,90%,48%)', 'hsl(220,28%,40%)', 'hsl(25,60%,65%)', 'hsl(220,14%,60%)', 'hsl(25,90%,35%)', 'hsl(220,28%,25%)'];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-sora font-bold">Demand Forecasting</h1>
          <p className="text-sm text-muted-foreground mt-0.5">AI-powered demand predictions for production planning</p>
        </div>
        <div className="flex items-center gap-3">
          <Select value={horizon} onValueChange={setHorizon}>
            <SelectTrigger className="w-36 h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">7-day forecast</SelectItem>
              <SelectItem value="14">14-day forecast</SelectItem>
              <SelectItem value="30">30-day forecast</SelectItem>
            </SelectContent>
          </Select>
          <Button onClick={runForecast} disabled={isForecasting}>
            {isForecasting ? <><RefreshCw className="w-4 h-4 mr-2 animate-spin" />Forecasting...</> : <><Sparkles className="w-4 h-4 mr-2" />Run Forecast</>}
          </Button>
        </div>
      </div>

      {isForecasting && (
        <div className="flex flex-col items-center justify-center py-16 space-y-3">
          <div className="w-14 h-14 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground font-medium">Generating {horizon}-day demand forecast...</p>
        </div>
      )}

      {forecasts.length > 0 && (
        <>
          {/* Chart */}
          <Card className="border border-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" /> {horizon}-Day Demand Forecast
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {productNames.map((name, i) => (
                    <Line key={name} type="monotone" dataKey={name} stroke={COLORS[i % COLORS.length]} strokeWidth={2} dot={{ r: 3 }} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Table */}
          <Card className="border border-border">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">Forecast Details</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/50">
                      <th className="text-left px-4 py-3 font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                      {productNames.map(name => <th key={name} className="text-left px-4 py-3 font-semibold text-muted-foreground uppercase tracking-wider">{name}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {forecasts.map((day, i) => (
                      <tr key={i} className="border-b border-border last:border-0 hover:bg-muted/30">
                        <td className="px-4 py-2.5 font-medium">{day.day_name} <span className="text-muted-foreground font-normal">{day.date}</span></td>
                        {(day.items || []).map(item => (
                          <td key={item.product_name} className="px-4 py-2.5">
                            <div className="font-semibold">{item.forecast_qty}</div>
                            <div className="text-[10px] text-muted-foreground">{item.confidence}% conf.</div>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {forecasts.length === 0 && !isForecasting && (
        <div className="flex flex-col items-center justify-center py-20 text-muted-foreground">
          <TrendingUp className="w-10 h-10 mb-3 opacity-30" />
          <p className="text-sm font-medium">No forecasts yet</p>
          <p className="text-xs mt-1">Click "Run Forecast" to generate demand predictions</p>
        </div>
      )}
    </div>
  );
}