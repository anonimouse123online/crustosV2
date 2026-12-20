import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SHIFT_REPORT_GUIDE } from '@/lib/shift-report-guidance';

const controls = {
  en: { previous: 'Previous', next: 'Next', skip: 'Skip', finish: 'Finish', step: 'Step', language: 'Guide language', close: 'Close guide' },
  ceb: { previous: 'Balik', next: 'Sunod', skip: 'Laktawi', finish: 'Human', step: 'Lakang', language: 'Pinulongan sa giya', close: 'Isira ang giya' },
};

export default function ShiftReportWalkthrough({ open, stepIndex, locale, onLocaleChange, onPrevious, onNext, onSkip, onFinish }) {
  const headingRef = useRef(null);
  const steps = SHIFT_REPORT_GUIDE[locale] || SHIFT_REPORT_GUIDE.en;
  const step = steps[Math.min(stepIndex, steps.length - 1)];
  const copy = controls[locale] || controls.en;

  useEffect(() => {
    if (!open) return undefined;
    const target = document.getElementById(step.target);
    target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    headingRef.current?.focus();
    const closeOnEscape = event => { if (event.key === 'Escape') onSkip(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open, step.target, onSkip]);

  if (!open) return null;
  return <aside role="dialog" aria-modal="false" aria-labelledby="shift-guide-title" className="fixed inset-x-3 bottom-3 z-[70] max-h-[72vh] overflow-y-auto rounded-xl border bg-card p-4 shadow-2xl sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[min(32rem,calc(100vw-2.5rem))] sm:p-5">
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{copy.step} {stepIndex + 1} of {steps.length}</p>
        <h2 id="shift-guide-title" ref={headingRef} tabIndex={-1} className="mt-1 text-base font-semibold focus:outline-none">{step.title}</h2>
      </div>
      <Button type="button" variant="ghost" size="icon" aria-label={copy.close} onClick={onSkip}><X className="h-4 w-4" /></Button>
    </div>
    <div className="my-3 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }} /></div>
    <p className="text-sm leading-relaxed">{step.body}</p>
    <label className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">{copy.language}
      <select value={locale} onChange={event => onLocaleChange(event.target.value)} className="h-8 rounded-md border bg-background px-2 text-foreground" aria-label={copy.language}>
        <option value="en">English</option><option value="ceb">Cebuano</option>
      </select>
    </label>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
      <div className="flex gap-2"><Button type="button" variant="ghost" size="sm" onClick={onSkip}>{copy.skip}</Button><Button type="button" variant="outline" size="sm" onClick={onPrevious} disabled={stepIndex === 0}><ChevronLeft className="mr-1 h-4 w-4" />{copy.previous}</Button></div>
      {stepIndex === steps.length - 1
        ? <Button type="button" size="sm" onClick={onFinish}>{copy.finish}</Button>
        : <Button type="button" size="sm" onClick={onNext}>{copy.next}<ChevronRight className="ml-1 h-4 w-4" /></Button>}
    </div>
  </aside>;
}
