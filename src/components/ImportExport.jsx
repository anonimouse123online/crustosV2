import { useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Download, Upload, FileSpreadsheet } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';
import { exportToCsv, downloadTemplate, parseCsvFile } from '@/lib/csvUtils';

/**
 * @param {{ entityName: string, queryKey: string[], columns: {key: string, type?: string}[], data: any[], filename: string,
 * transform?: (row: any) => any, flatten?: (row: any) => any[], aggregate?: (rows: any[]) => any[] }} props
 */
export default function ImportExport({
  entityName, queryKey, columns, data, filename,
  transform, flatten, aggregate,
}) {
  const [importing, setImporting] = useState(false);
  const fileRef = useRef(null);
  const { toast } = useToast();
  const qc = useQueryClient();
  const keys = columns.map(c => c.key);

  const coerce = (r) => {
    const obj = {};
    columns.forEach(c => {
      const raw = r[c.key];
      if (c.type === 'number') obj[c.key] = raw === '' || raw == null ? 0 : parseFloat(raw);
      else if (c.type === 'boolean') obj[c.key] = raw === 'true' || raw === '1' || raw === true;
      else obj[c.key] = raw ?? '';
    });
    return obj;
  };

  const handleExport = () => {
    const rows = flatten ? (data || []).flatMap(flatten) : (data || []);
    exportToCsv(filename, rows, keys);
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const parsed = await parseCsvFile(file);
      let records;
      if (aggregate) records = aggregate(parsed);
      else if (transform) records = parsed.map(transform).filter(Boolean);
      else records = parsed.map(coerce).filter(r => r[keys[0]]);
      if (!records || records.length === 0) {
        toast({ title: 'No valid rows to import', variant: 'destructive' });
      } else {
        await api.entities[entityName].bulkCreate(records);
        qc.invalidateQueries({ queryKey });
        toast({ title: `Imported ${records.length} records` });
      }
    } catch (err) {
      toast({ title: 'Import failed', description: err.message, variant: 'destructive' });
    }
    setImporting(false);
    e.target.value = '';
  };

  return (
    <div className="flex items-center gap-2">
      <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={handleImport} />
      <Button variant="outline" size="sm" onClick={handleExport} disabled={!data || data.length === 0}>
        <Download className="w-4 h-4 mr-1.5" /> Export CSV
      </Button>
      <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={importing}>
        <Upload className="w-4 h-4 mr-1.5" /> {importing ? 'Importing...' : 'Import CSV'}
      </Button>
      <Button variant="ghost" size="sm" onClick={() => downloadTemplate(filename + '_template', keys)} title="Download CSV template">
        <FileSpreadsheet className="w-4 h-4 mr-1.5" /> Template
      </Button>
    </div>
  );
}
