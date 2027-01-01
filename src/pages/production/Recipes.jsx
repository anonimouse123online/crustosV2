import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Plus, Search, Edit, Trash2, ChevronDown, ChevronRight } from 'lucide-react';
import ImportExport from '@/components/ImportExport';
import BomImport from '@/components/BomImport';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';

export default function Recipes() {
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [form, setForm] = useState(/** @type {{product_name: string, product_id: string, batch_size: string, batch_unit: string, yield_percentage: string, version: string, instructions: string, is_active: boolean, ingredients: any[]}} */ ({ product_name: '', product_id: '', batch_size: '', batch_unit: 'pcs', yield_percentage: '100', version: '1.0', instructions: '', is_active: true, ingredients: [] }));
  const [editId, setEditId] = useState(null);
  const { toast } = useToast();
  const { user } = useAuth();
  const canManageRecipes = user?.role === 'admin';
  const qc = useQueryClient();

  const { data: recipes = [], isLoading } = useQuery({ queryKey: ['recipes'], queryFn: () => api.entities.Recipe.list() });
  const { data: products = [] } = useQuery({ queryKey: ['products'], queryFn: () => api.entities.Product.filter({ status: 'active' }) });
  const { data: ingredients = [] } = useQuery({ queryKey: ['ingredients'], queryFn: () => api.entities.Ingredient.filter({ status: 'active' }) });

  const saveMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => editId ? api.entities.Recipe.update(editId, data) : api.entities.Recipe.create(data),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['recipes'] }); setShowModal(false); toast({ title: editId ? 'Recipe updated' : 'Recipe created' }); },
  });

  const deleteMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => api.entities.Recipe.delete(id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['recipes'] }); toast({ title: 'Recipe deleted' }); },
  });

  const addIngredientLine = () => setForm(f => ({ ...f, ingredients: [...f.ingredients, { ingredient_id: '', ingredient_name: '', quantity: '', unit: 'kg' }] }));
  const updateIngredientLine = (idx, field, val) => setForm(f => ({ ...f, ingredients: f.ingredients.map((ing, i) => i === idx ? { ...ing, [field]: val } : ing) }));
  const removeIngredientLine = (idx) => setForm(f => ({ ...f, ingredients: f.ingredients.filter((_, i) => i !== idx) }));

  const filtered = recipes.filter(r => (r.product_name || '').toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-sora font-bold">Recipes & Bill of Materials</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{recipes.length} recipes defined</p>
        </div>
        <div className="flex items-center gap-2">
          {canManageRecipes && <ImportExport entityName="Recipe" queryKey={['recipes']} data={recipes} filename="recipes_bom" columns={[
            { key: 'product_name' }, { key: 'product_id' }, { key: 'batch_size', type: 'number' }, { key: 'batch_unit' },
            { key: 'yield_percentage', type: 'number' }, { key: 'version' }, { key: 'is_active' }, { key: 'instructions' },
            { key: 'ingredient_name' }, { key: 'ingredient_id' }, { key: 'quantity', type: 'number' }, { key: 'unit' }, { key: 'is_optional' },
          ]} flatten={(recipe) => {
            const meta = { product_name: recipe.product_name, product_id: recipe.product_id, batch_size: recipe.batch_size, batch_unit: recipe.batch_unit, yield_percentage: recipe.yield_percentage, version: recipe.version, is_active: recipe.is_active, instructions: recipe.instructions };
            if (!recipe.ingredients || recipe.ingredients.length === 0) return [{ ...meta, ingredient_name: '', ingredient_id: '', quantity: '', unit: '', is_optional: '' }];
            return recipe.ingredients.map(ing => ({ ...meta, ingredient_name: ing.ingredient_name, ingredient_id: ing.ingredient_id, quantity: ing.quantity, unit: ing.unit, is_optional: ing.is_optional }));
          }} aggregate={(rows) => {
            const groups = {};
            rows.forEach(r => {
              const k = r.product_name;
              if (!k) return;
              if (!groups[k]) groups[k] = { meta: r, ingredients: [] };
              if (r.ingredient_name) groups[k].ingredients.push({ ingredient_name: r.ingredient_name, ingredient_id: r.ingredient_id, quantity: parseFloat(r.quantity) || 0, unit: r.unit, is_optional: r.is_optional === 'true' || r.is_optional === true });
            });
            return Object.values(groups).map(g => ({
              product_name: g.meta.product_name, product_id: g.meta.product_id,
              batch_size: parseFloat(g.meta.batch_size) || 0, batch_unit: g.meta.batch_unit || 'pcs',
              yield_percentage: parseFloat(g.meta.yield_percentage) || 100, version: g.meta.version || '1.0',
              is_active: g.meta.is_active !== 'false', instructions: g.meta.instructions || '',
              ingredients: g.ingredients,
            }));
          }} />}
          {canManageRecipes && <BomImport />}
          {canManageRecipes && <Button size="sm" onClick={() => { setForm({ product_name: '', product_id: '', batch_size: '', batch_unit: 'pcs', yield_percentage: '100', version: '1.0', instructions: '', is_active: true, ingredients: [] }); setEditId(null); setShowModal(true); }}>
            <Plus className="w-4 h-4 mr-1.5" /> New Recipe
          </Button>}
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input className="pl-9" placeholder="Search recipes..." value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      <div className="space-y-3">
        {isLoading ? (
          Array(3).fill(0).map((_, i) => <div key={i} className="h-16 bg-muted animate-pulse rounded-xl" />)
        ) : filtered.length === 0 ? (
          <Card className="border border-border"><CardContent className="py-10 text-center text-sm text-muted-foreground">No recipes found. Create your first recipe to define ingredient requirements.</CardContent></Card>
        ) : filtered.map(recipe => (
          <Card key={recipe.id} className="border border-border overflow-hidden">
            <div
              className="flex items-center justify-between p-4 cursor-pointer hover:bg-muted/30 transition-colors"
              onClick={() => setExpanded(expanded === recipe.id ? null : recipe.id)}
            >
              <div className="flex items-center gap-3">
                {expanded === recipe.id ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
                <div>
                  <p className="font-semibold text-sm">{recipe.product_name}</p>
                  <p className="text-xs text-muted-foreground">v{recipe.version} · Batch: {recipe.batch_size} {recipe.batch_unit} · Yield: {recipe.yield_percentage}%</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant="outline" className="text-[10px]">{recipe.ingredients?.length || 0} ingredients</Badge>
                <Badge variant="outline" className={`text-[10px] ${recipe.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : ''}`}>
                  {recipe.is_active ? 'Active' : 'Inactive'}
                </Badge>
                  {canManageRecipes && <><button onClick={(e) => { e.stopPropagation(); setForm({ ...recipe }); setEditId(recipe.id); setShowModal(true); }} className="text-muted-foreground hover:text-primary"><Edit className="w-3.5 h-3.5" /></button>
                  <button onClick={(e) => { e.stopPropagation(); deleteMutation.mutate(recipe.id); }} className="text-muted-foreground hover:text-destructive"><Trash2 className="w-3.5 h-3.5" /></button></>}
              </div>
            </div>
            {expanded === recipe.id && recipe.ingredients?.length > 0 && (
              <div className="border-t border-border bg-muted/20 px-4 py-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Ingredients per batch</p>
                <div className="mobile-table-scroll">
                <table className="w-full text-xs">
                  <thead><tr className="text-muted-foreground"><th className="text-left py-1">Ingredient</th><th className="text-left py-1">Quantity</th><th className="text-left py-1">Unit</th></tr></thead>
                  <tbody>
                    {recipe.ingredients.map((ing, i) => (
                      <tr key={i} className="border-t border-border/50">
                        <td className="py-1.5">{ing.ingredient_name}</td>
                        <td className="py-1.5 font-medium">{ing.quantity}</td>
                        <td className="py-1.5 text-muted-foreground">{ing.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            )}
          </Card>
        ))}
      </div>

      {/* Modal */}
      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle className="font-sora">{editId ? 'Edit Recipe' : 'New Recipe'}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-3 max-[639px]:grid-cols-1">
              <div className="col-span-2">
                <Label className="text-xs">Product</Label>
                <Select value={form.product_name} onValueChange={v => { const p = products.find(p => p.name === v); setForm(f => ({ ...f, product_name: v, product_id: p?.id || '' })); }}>
                  <SelectTrigger className="mt-1 h-8 text-sm"><SelectValue placeholder="Select product" /></SelectTrigger>
                  <SelectContent>{products.map(p => <SelectItem key={p.id} value={p.name}>{p.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Batch Size</Label>
                <Input type="number" value={form.batch_size} onChange={e => setForm(f => ({ ...f, batch_size: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
              <div>
                <Label className="text-xs">Batch Unit</Label>
                <Input value={form.batch_unit} onChange={e => setForm(f => ({ ...f, batch_unit: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
              <div>
                <Label className="text-xs">Yield %</Label>
                <Input type="number" value={form.yield_percentage} onChange={e => setForm(f => ({ ...f, yield_percentage: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
              <div>
                <Label className="text-xs">Version</Label>
                <Input value={form.version} onChange={e => setForm(f => ({ ...f, version: e.target.value }))} className="mt-1 h-8 text-sm" />
              </div>
            </div>

            {/* Ingredients BOM */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <Label className="text-xs font-semibold uppercase tracking-wider">Bill of Materials</Label>
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={addIngredientLine}><Plus className="w-3 h-3 mr-1" />Add</Button>
              </div>
              <div className="space-y-2">
                {form.ingredients.map((ing, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <Select value={ing.ingredient_name} onValueChange={v => { const ingData = ingredients.find(i => i.name === v); updateIngredientLine(idx, 'ingredient_name', v); updateIngredientLine(idx, 'ingredient_id', ingData?.id || ''); updateIngredientLine(idx, 'unit', ingData?.unit || 'kg'); }}>
                      <SelectTrigger className="flex-1 h-7 text-xs"><SelectValue placeholder="Ingredient" /></SelectTrigger>
                      <SelectContent>{ingredients.map(i => <SelectItem key={i.id} value={i.name}>{i.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input type="number" placeholder="Qty" value={ing.quantity} onChange={e => updateIngredientLine(idx, 'quantity', e.target.value)} className="w-20 h-7 text-xs" />
                    <Input placeholder="Unit" value={ing.unit} onChange={e => updateIngredientLine(idx, 'unit', e.target.value)} className="w-16 h-7 text-xs" />
                    <button onClick={() => removeIngredientLine(idx)} className="text-destructive"><Trash2 className="w-3.5 h-3.5" /></button>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button size="sm" onClick={() => saveMutation.mutate({ ...form, batch_size: parseFloat(form.batch_size) || 0, yield_percentage: parseFloat(form.yield_percentage) || 100 })} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Recipe'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
