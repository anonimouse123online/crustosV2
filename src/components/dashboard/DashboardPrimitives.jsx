import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

/** @typedef {{ title: string, value: import('react').ReactNode, detail?: import('react').ReactNode, icon?: import('react').ComponentType<{className?: string, 'aria-hidden'?: boolean | 'true' | 'false'}>, unavailable?: boolean }} DashboardKpiProps */
/** @param {DashboardKpiProps} props */
export function DashboardKpi({ title, value, detail, icon: Icon, unavailable = false }) {
  return (
    <Card className="min-w-0 border-border shadow-sm">
      <CardContent className="flex min-h-[112px] items-start justify-between gap-3 p-4 md:p-5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p className={`mt-2 truncate font-sora text-xl font-semibold ${unavailable ? 'text-muted-foreground' : 'text-foreground'}`}>{value}</p>
          {detail && <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>}
        </div>
        {Icon && <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="h-4 w-4" aria-hidden="true" /></span>}
      </CardContent>
    </Card>
  );
}

/** @param {{ title: string, description?: string, emptyMessage: string, children?: import('react').ReactNode }} props */
export function DashboardChartCard({ title, description, emptyMessage, children }) {
  return (
    <Card className="border-border shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </CardHeader>
      <CardContent>
        {children || <div className="flex h-[210px] items-center justify-center rounded-lg border border-dashed bg-muted/20 px-5 text-center text-sm text-muted-foreground">{emptyMessage}</div>}
      </CardContent>
    </Card>
  );
}

/** @param {{ title: string, description?: string, children?: import('react').ReactNode, className?: string }} props */
export function DashboardPanel({ title, description, children, className = '' }) {
  return (
    <Card className={`border-border shadow-sm ${className}`}>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{title}</CardTitle>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** @param {{ title: string, subtitle: string, action?: import('react').ReactNode }} props */
export function DashboardPageHeader({ title, subtitle, action }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-sora text-xl font-bold tracking-tight md:text-2xl">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </header>
  );
}

/** @param {{ label: string, value: import('react').ReactNode, detail?: import('react').ReactNode }} props */
export function ModuleMetric({ label, value, detail }) {
  return <div className="rounded-lg border bg-background p-3"><p className="text-lg font-semibold tabular-nums">{value ?? '—'}</p><p className="mt-1 text-xs font-medium">{label}</p>{detail && <p className="mt-0.5 text-[11px] text-muted-foreground">{detail}</p>}</div>;
}
