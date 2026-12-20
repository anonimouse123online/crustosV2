import { useId, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { FIELD_HELP } from '@/lib/shift-report-guidance';

export default function HelpTooltip({ helpKey, label, locale = 'en' }) {
  const id = useId();
  const buttonRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const description = FIELD_HELP[helpKey]?.[locale] || FIELD_HELP[helpKey]?.en || '';
  const show = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) setAlignRight(window.innerWidth - rect.right < 280);
    setOpen(true);
  };
  return <span className="relative inline-flex align-middle">
    <button
      ref={buttonRef}
      type="button"
      aria-label={`Help: ${label}`}
      aria-expanded={open}
      aria-describedby={open ? id : undefined}
      className="ml-1 inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onFocus={show}
      onClick={() => { if (open) setOpen(false); else show(); }}
      onKeyDown={event => { if (event.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } }}
      onBlur={event => { if (!event.currentTarget.parentElement?.contains(event.relatedTarget)) setOpen(false); }}
    ><HelpCircle aria-hidden="true" className="h-4 w-4" /></button>
    {open && <span id={id} role="tooltip" className={`absolute top-full z-50 mt-2 block w-64 max-w-[calc(100vw-2rem)] rounded-md border bg-popover p-3 text-left text-xs font-normal leading-relaxed text-popover-foreground shadow-lg ${alignRight ? 'right-0' : 'left-0'}`}>
      {description}
    </span>}
  </span>;
}
