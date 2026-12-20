import { performance } from 'node:perf_hooks';
import * as XLSX from 'xlsx';
import { buildShiftWorkbookPlan, parseShiftWorkbook } from '../services/spreadsheet-import.js';

const headers = ['breakdown_date','branch_id','branch_name','shift','product_id','product_name','kg','beg_qty','produced_qty','pull_out_qty','Delivery_return','balance_qty','unit_price','total_qty_sold','total_amount'];
for (const count of [1_000,10_000,50_000]) {
  const rows = Array.from({ length: count }, (_, index) => [46232,11,'Biasong','AM',`SKU-${index % 300}`,`Product ${index % 300}`,null,12,8,1,0,11,5,8,40]);
  const workbook = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers,...rows]), '7-29-26-AM');
  const file = XLSX.write(workbook,{type:'buffer',bookType:'xlsx'}); const start = performance.now();
  const parsed = parseShiftWorkbook(file,{fileName:'benchmark.xlsx',branchName:'Biasong'}); const parseMs = performance.now()-start;
  const planStart = performance.now(); buildShiftWorkbookPlan(parsed,{branchId:'benchmark-biasong',branchName:'Biasong',products:[]}); const planMs=performance.now()-planStart;
  console.log(JSON.stringify({rows:count,fileBytes:file.length,parseMs:Math.round(parseMs),planMs:Math.round(planMs),totalMs:Math.round(parseMs+planMs),rssMiB:Math.round(process.memoryUsage().rss/1024/1024),heapUsedMiB:Math.round(process.memoryUsage().heapUsed/1024/1024)}));
}
