import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { FileUp } from 'lucide-react';
import { useToast } from '@/components/ui/use-toast';

export default function BomImport() {
  const fileRef = useRef(null);
  const { toast } = useToast();
  const handleFile = (event) => {
    if (!event.target.files?.[0]) return;
    toast({ title: 'BOM import is unavailable', description: 'The independent backend does not yet have a validated XLSX parser and import workflow.', variant: 'destructive' });
    event.target.value = '';
  };

  return (
    <>
      <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleFile} />
      <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
        <FileUp className="w-4 h-4 mr-1.5" /> Import BOM (xlsx)
      </Button>
    </>
  );
}
