import { useEffect, useRef } from 'react';
import { useToast } from '@/components/ui/use-toast';
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle } from '@/components/ui/toast';
import { createPausableTimer } from '@/lib/toast-utils';

function ToastItem({ item, dismiss }) {
  const { id, title, description, action, open, type, duration, variant } = item;
  const timerRef = useRef(null);
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);
  const dismissRef = useRef(dismiss);
  const scheduleRef = useRef(null);

  dismissRef.current = dismiss;
  scheduleRef.current = () => {
    if (!open || hoveredRef.current || focusedRef.current || timerRef.current) return;
    timerRef.current = createPausableTimer(() => {
      timerRef.current = null;
      dismissRef.current(id);
    }, duration);
  };

  const pauseTimer = () => timerRef.current?.pause();

  const resumeTimer = () => {
    if (hoveredRef.current || focusedRef.current) return;
    if (timerRef.current) timerRef.current.resume();
    else scheduleRef.current?.();
  };

  useEffect(() => {
    if (open) scheduleRef.current?.();
    return () => {
      timerRef.current?.clear();
      timerRef.current = null;
    };
  }, [id, duration, open]);

  const setHovered = value => {
    hoveredRef.current = value;
    if (value) pauseTimer(); else resumeTimer();
  };
  const setFocused = value => {
    focusedRef.current = value;
    if (value) pauseTimer(); else resumeTimer();
  };

  const toastVariant = variant || (type === 'error' ? 'destructive' : type);
  return (
    <Toast
      variant={toastVariant}
      data-state={open ? 'open' : 'closed'}
      role={type === 'error' ? 'alert' : 'status'}
      aria-live={type === 'error' ? 'assertive' : 'polite'}
      aria-atomic="true"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    >
      <div className="grid min-w-0 flex-1 gap-1">
        {title && <ToastTitle>{title}</ToastTitle>}
        {description && <ToastDescription>{description}</ToastDescription>}
      </div>
      {action}
      <ToastClose aria-label="Dismiss notification" title="Dismiss notification" onClick={() => dismiss(id)} />
    </Toast>
  );
}

export function Toaster() {
  const { toasts, dismiss } = useToast();

  return (
    <ToastProvider aria-label="Notifications">
      {toasts.map(item => <ToastItem key={item.id} item={item} dismiss={dismiss} />)}
    </ToastProvider>
  );
}
