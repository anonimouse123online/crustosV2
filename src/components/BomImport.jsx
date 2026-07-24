import { useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { FileUp } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function BomImport() {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const { toast } = useToast();
  const qc = useQueryClient();

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const up = await base44.integrations.Core.UploadFile({ file });
      const res = await base44.functions.invoke('importBOM', { file_url: up.file_url });
      const c = res.data?.created || {};
      toast({ title: 'BOM imported', description: `${c.products || 0} products, ${c.ingredients || 0} ingredients, ${c.recipes || 0} recipes` });
      qc.invalidateQueries(['recipes']);
      qc.invalidateQueries(['products']);
      qc.invalidateQueries(['ingredients']);
    } catch (err) {
      toast({ title: 'BOM import failed', description: err.message, variant: 'destructive' });
    }
    setBusy(false);
    e.target.value = '';
  };

  return (
    <>
      <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleFile} />
      <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()} disabled={busy}>
        <FileUp className="w-4 h-4 mr-1.5" /> {busy ? 'Importing...' : 'Import BOM (xlsx)'}
      </Button>
    </>
  );
}