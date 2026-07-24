import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';
import * as XLSX from 'npm:xlsx@0.18.5';

// Parse a bakery BOM "Control" sheet into products + ingredient lines.
// Layout per product block:
//   [product header]  col A = "Name: <Product>" (or "<Product>"), col B = batch size, col C = unit, col E = cost/piece, col H = selling price
//   [sub-recipe hdr]  col A = section name (e.g. "Dough"), col B = null
//   [column labels]   col B = "Quantity", col C = "Unit", col E = "unit cost / kg", col F = "TOTAL"
//   [ingredient rows] col A = ingredient name, col B = qty, col C = unit, col E = unit cost
function parseSheet(raw) {
  const isNum = (v) => typeof v === 'number' && !Number.isNaN(v);
  const products = [];
  let cur = null;
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    const a = r[0], b = r[1], c = r[2], e = r[4], f = r[5], g = r[6], h = r[7];
    if (a == null && b == null && c == null) continue; // blank/label row
    // Candidate row: name + qty + unit
    if (typeof a === 'string' && isNum(b) && typeof c === 'string') {
      // Product header has no TOTAL (f null) and a "Selling Price" label in col G
      const isHeader = f == null && (g != null || /^Name:/i.test(a));
      if (isHeader) {
        const name = a.replace(/^Name:\s*/i, '').trim();
        cur = { name, batch_size: b, batch_unit: c, cost_per_piece: isNum(e) ? e : null, selling_price: isNum(h) ? h : null, ingredients: [] };
        products.push(cur);
        continue;
      }
      // Otherwise it's an ingredient row
      if (cur) {
        cur.ingredients.push({ ingredient_name: String(a).trim(), quantity: b, unit: c, unit_cost: isNum(e) ? e : null });
      }
      continue;
    }
    // Sub-recipe header / column-label row: a is string but b is null (or b is "Quantity")
    // — skip as section divider
  }
  return products;
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { file_url, dry_run = false } = await req.json();
    const resp = await fetch(file_url);
    const buf = await resp.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const raw = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null });
    const parsed = parseSheet(raw);

    if (dry_run) {
      return Response.json({ product_count: parsed.length, summary: parsed.map(p => ({ name: p.name, batch_size: p.batch_size, batch_unit: p.batch_unit, cost_per_piece: p.cost_per_piece, selling_price: p.selling_price, ingredient_count: p.ingredients.length })) });
    }

    // Real import: upsert products, ingredients, recipes
    const existingProducts = await base44.asServiceRole.entities.Product.filter({});
    const existingIngredients = await base44.asServiceRole.entities.Ingredient.filter({});
    const prodByName = new Map(existingProducts.map(p => [(p.name || '').toLowerCase(), p]));
    const ingByName = new Map(existingIngredients.map(x => [(x.name || '').toLowerCase(), x]));

    const created = { products: 0, ingredients: 0, recipes: 0 };
    const report = [];

    for (const p of parsed) {
      // Product
      let prod = prodByName.get(p.name.toLowerCase());
      if (!prod) {
        const costPrice = p.cost_per_piece != null ? Number(p.cost_per_piece.toFixed(4)) : 0;
        const sellingPrice = p.selling_price != null ? Number(p.selling_price.toFixed(2)) : (costPrice > 0 ? Number((costPrice * 1.3).toFixed(2)) : 0);
        prod = await base44.asServiceRole.entities.Product.create({ name: p.name, category: 'bread', product_type: 'finished_good', unit: p.batch_unit || 'pcs', cost_price: costPrice, selling_price: sellingPrice, status: 'active' });
        prodByName.set(p.name.toLowerCase(), prod);
        created.products++;
      }
      // Ingredients + recipe lines
      const recipeLines = [];
      for (const ing of p.ingredients) {
        let ingRec = ingByName.get(ing.ingredient_name.toLowerCase());
        if (!ingRec) {
          ingRec = await base44.asServiceRole.entities.Ingredient.create({ name: ing.ingredient_name, unit: ing.unit || 'kg', cost_per_unit: ing.unit_cost != null ? Number(ing.unit_cost.toFixed(2)) : 0, current_stock: 0, status: 'active' });
          ingByName.set(ing.ingredient_name.toLowerCase(), ingRec);
          created.ingredients++;
        }
        recipeLines.push({ ingredient_id: ingRec.id, ingredient_name: ing.ingredient_name, quantity: ing.quantity, unit: ing.unit });
      }
      // Recipe
      await base44.asServiceRole.entities.Recipe.create({
        product_id: prod.id,
        product_name: prod.name,
        version: '1.0',
        batch_size: p.batch_size,
        batch_unit: p.batch_unit,
        minimum_batch_qty: p.batch_size,
        yield_percentage: 100,
        is_active: true,
        ingredients: recipeLines,
      });
      created.recipes++;
      report.push({ product: p.name, batch_size: p.batch_size, ingredients: recipeLines.length });
    }

    return Response.json({ created, report });
  } catch (error) {
    return Response.json({ error: error.message, stack: error.stack }, { status: 500 });
  }
});