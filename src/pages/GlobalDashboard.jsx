import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { useAuth } from '@/lib/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AlertTriangle, Factory, Package, RefreshCw, ShoppingBag } from 'lucide-react';
import { DashboardChartCard, DashboardKpi, DashboardPageHeader, DashboardPanel, ModuleMetric } from '@/components/dashboard/DashboardPrimitives';
import ShiftSalesDetails from '@/components/dashboard/ShiftSalesDetails';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const php = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });

export default function GlobalDashboard() {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const { data, isLoading, isError, refetch, isFetching } = useQuery({ queryKey: ['global-dashboard'], queryFn: api.dashboard.global, retry: false, refetchInterval: 30_000, refetchOnWindowFocus: true });
  const branches = data?.branches || [];
  const selected = branchFilter === 'all' ? null : branches.find(branch => branch.id === branchFilter);
  const selectedBranchQuery = useQuery({ queryKey: ['global-branch-dashboard', selected?.id], queryFn: () => api.dashboard.branch(selected.id), enabled: Boolean(selected), refetchInterval: 30000, refetchOnWindowFocus: true });
  const shiftReporting = selected ? selectedBranchQuery.data?.shift_reporting : data?.shift_reporting;
  const shiftFinancials = shiftReporting?.financials;
  const weeklySalesTrend = shiftReporting?.weekly_sales_trend || [];
  const weeklyChartData = weeklySalesTrend.map(point => ({ ...point, recorded_sales_chart: Number(point.report_count) > 0 ? Number(point.recorded_sales) : null }));
  const totals = data?.totals || {};
  const inventory = selected?.inventory || totals.inventory || {};
  const inventoryWarningCount = selected ? inventory.warning_count : inventory.known_warning_count;
  const inventoryWarningDetail = selected
    ? `${inventory.out_of_stock ?? 0} out of stock · ${inventory.unverified ?? 0} unverified`
    : `${inventory.out_of_stock_ingredients ?? 0} out of stock · ${inventory.branches_with_incomplete_setup ?? 0} branches need setup`;
  const productionScope = selected || totals;
  const activeProductionCount = productionScope.in_progress_production;
  const visible = useMemo(() => branches.filter(branch => (branchFilter === 'all' || branch.id === branchFilter) && `${branch.name} ${branch.code}`.toLowerCase().includes(search.toLowerCase())), [branches, branchFilter, search]);
  const operationalAlerts = useMemo(() => {
    const scope = selected ? [selected] : branches;
    return scope.flatMap(branch => {
      const stockAlerts = (branch.inventory?.items || []).filter(item => ['low_stock','out_of_stock'].includes(item.stock_status)).map(item => ({
        key: `${branch.id}:${item.id}`, title: `${item.stock_status === 'out_of_stock' ? 'Out of stock' : 'Low stock'} · ${item.name}`,
        detail: `${branch.name} · ${item.current_stock} ${item.unit} remaining`, critical: item.stock_status === 'out_of_stock',
      }));
      if (!branch.inventory?.setup_complete) stockAlerts.unshift({ key: `${branch.id}:setup`, title: 'Inventory setup incomplete', detail: `${branch.name} has ${branch.inventory?.unverified ?? 0} unverified ingredient balances.` });
      if (branch.pending_production > 0) stockAlerts.push({ key: `${branch.id}:production`, title: 'Production awaiting start', detail: `${branch.pending_production} draft or scheduled orders at ${branch.name}.` });
      return stockAlerts;
    });
  }, [branches, selected]);
  const alerts = [...operationalAlerts, ...(shiftReporting?.alerts || []).map(alert => ({ ...alert, key: alert.id, critical: alert.severity === 'critical' }))];
  for (const branch of shiftReporting?.reporting?.unconfigured_branches || []) alerts.push({ key: `schedule:${branch.branch_id}`, title: 'Reporting schedule not configured', detail: `${branch.branch_name} has no shift-reporting start date. Missing reports are not inferred for earlier dates.` });
  const shownStaff = selected ? selected.staff_count : totals.assigned_employees;
  const shownOrders = selected ? selected.production_orders : totals.production_orders;
  const shownPurchases = selected ? selected.purchase_orders : totals.purchase_orders;
  const shownProducts = selected ? selected.products : totals.products;
  const shownIngredients = selected ? selected.inventory?.total_ingredients : totals.ingredients;
  const shownBranches = selected ? 1 : totals.registered_branches ?? totals.branches;
  const shownScheduled = productionScope.scheduled_production;
  const shownDraft = productionScope.draft_production;
  const shownCompleted = productionScope.completed_production;

  if (isLoading) return <div className="p-5 text-sm text-muted-foreground md:p-6">Loading branch monitoring…</div>;
  if (isError) return <div className="p-5 md:p-6"><DashboardPanel title="Executive dashboard unavailable"><p className="text-sm text-muted-foreground">The server could not load authorized operational summaries.</p><Button className="mt-4" variant="outline" onClick={() => refetch()}>Retry</Button></DashboardPanel></div>;

  return <main className="space-y-5 p-5 md:p-6">
    <DashboardPageHeader title="Executive Dashboard" subtitle={`Operational overview · ${dateLabel.format(new Date())}`} action={<>
      <select className="h-9 max-w-[220px] rounded-md border bg-card px-3 text-sm" value={branchFilter} onChange={event => setBranchFilter(event.target.value)} aria-label="Filter dashboard by branch"><option value="all">All branches</option>{branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select>
      <Button variant="outline" size="icon" onClick={() => refetch()} disabled={isFetching} aria-label="Refresh dashboard"><RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /></Button>
    </>} />

    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Executive indicators">
      <DashboardKpi title="Today's Sales" value={shiftFinancials?.recorded_sales == null ? 'Unavailable' : php.format(Number(shiftFinancials.recorded_sales))} detail={shiftFinancials?.recorded_sales == null ? 'Recorded shift sales are unavailable.' : `${php.format(Number(shiftFinancials.confirmed_sales || 0))} confirmed · ${php.format(Number(shiftFinancials.provisional_sales || 0))} provisional`} icon={ShoppingBag} unavailable={shiftFinancials?.recorded_sales == null} />
      <DashboardKpi title="Gross Margin" value={shiftFinancials?.gross_margin_available ? php.format(Number(shiftFinancials.gross_margin)) : 'Cost data unavailable'} detail={shiftFinancials?.gross_margin_available ? `Product sales less recorded product costs${Number(shiftFinancials.provisional_sales) > 0 ? ` · includes ${php.format(Number(shiftFinancials.provisional_sales))} provisional sales` : ''}` : 'Cost data unavailable'} icon={Package} unavailable={!shiftFinancials?.gross_margin_available} />
      <DashboardKpi title="Active Production" value={activeProductionCount ?? 'Unavailable'} detail={selected ? selected.name : 'Across active branches'} icon={Factory} unavailable={activeProductionCount == null} />
      <DashboardKpi title="Low Stock Alerts" value={inventoryWarningCount ?? 'Unavailable'} detail={selected ? inventoryWarningDetail : `${inventory.out_of_stock_ingredients ?? 0} out of stock · ${inventory.unverified ?? 0} unverified`} icon={AlertTriangle} unavailable={inventoryWarningCount == null} />
    </section>

    <section className="grid grid-cols-1 gap-4 xl:grid-cols-2" aria-label="Sales charts">
      <DashboardChartCard title="Weekly Sales Trend" description="Saved shift report sales · Sunday to Saturday. Provisional reports are included until confirmed." emptyMessage="No recorded shift sales are available for this week.">
        {weeklyChartData.some(point => point.recorded_sales_chart != null) && <ResponsiveContainer width="100%" height={220}><BarChart data={weeklyChartData}><CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" /><XAxis dataKey="business_date" tick={{ fontSize: 10 }} tickFormatter={value => value.slice(5)} /><YAxis tick={{ fontSize: 10 }} /><Tooltip formatter={value => [php.format(Number(value) || 0), 'Recorded sales']} labelFormatter={(value, rows) => `${value}${Number(rows?.[0]?.payload?.provisional_report_count) > 0 ? ` · ${rows[0].payload.provisional_report_count} provisional report(s)` : ''}`} /><Bar dataKey="recorded_sales_chart" name="Recorded sales" fill="hsl(25,90%,48%)" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>}
      </DashboardChartCard>
    </section>

    <ShiftSalesDetails financials={shiftFinancials} reporting={shiftReporting?.reporting} productSales={shiftReporting?.product_sales} categorySales={shiftReporting?.category_sales} />
    {Number(shiftReporting?.historical_imports?.financials?.report_count) > 0 && <ShiftSalesDetails
      title="Historical Imported Reports"
      description={`Persisted imported shift reports · ${shiftReporting.historical_imports.business_date_from} to ${shiftReporting.historical_imports.business_date_to}`}
      financials={shiftReporting.historical_imports.financials}
      productSales={shiftReporting.historical_imports.product_sales}
      categorySales={shiftReporting.historical_imports.category_sales}
      showReportingCompleteness={false}
    />}

    <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <DashboardPanel title={selected ? 'Branch Alerts' : 'System Alerts'} description="Supported operational signals from current branch records">
        {alerts.length ? <ul className="space-y-3">{alerts.slice(0, 10).map(alert => <li key={alert.key} className="flex items-start gap-3 rounded-lg border p-3"><AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${alert.critical ? 'text-destructive' : 'text-amber-600'}`} /><div><p className="text-sm font-medium">{alert.title}</p><p className="mt-0.5 text-xs text-muted-foreground">{alert.detail}</p></div></li>)}</ul> : <div className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">No supported unresolved alerts are recorded in this view. Missing or unverified information is reported separately.</div>}
        {data.data_quality && Object.values(data.data_quality).some(value => value > 0) && !selected && <p className="mt-4 rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">Some records are excluded from branch totals because they have no branch assignment or an unclassified status.</p>}
      </DashboardPanel>
      <DashboardPanel title="Module Overview" description="Recorded operational coverage">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <ModuleMetric label="Branches" value={shownBranches} detail="Registered locations" />
          {!selected && <ModuleMetric label="Active branches" value={totals.active_branches ?? 'Unavailable'} detail="Included in operational totals" />}
          <ModuleMetric label="Active staff" value={shownStaff} detail="Assigned to branches" />
          <ModuleMetric label="Products" value={shownProducts} detail="Active catalog" />
          <ModuleMetric label="Ingredients tracked" value={shownIngredients} detail="Catalog scope" />
          <ModuleMetric label="Production orders" value={shownOrders} detail="Recorded orders" />
          <ModuleMetric label="In progress" value={activeProductionCount ?? 'Unavailable'} detail="Active production" />
          <ModuleMetric label="Scheduled" value={shownScheduled ?? 'Unavailable'} detail="Scheduled orders" />
          <ModuleMetric label="Completed" value={shownCompleted ?? 'Unavailable'} detail="Completed orders" />
          <ModuleMetric label="Draft" value={shownDraft ?? 'Unavailable'} detail="Draft orders" />
          <ModuleMetric label="Purchase orders" value={shownPurchases} detail="Recorded orders" />
        </div>
      </DashboardPanel>
    </section>

    {!selected && <DashboardPanel title="Branch Overview" description="Open a bakery to inspect its authorized operational records" className="mt-1">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{branches.length} registered branches · {branches.filter(branch => branch.status === 'active').length} active</p><Input className="h-9 max-w-xs bg-card" placeholder="Search branches" value={search} onChange={event => setSearch(event.target.value)} aria-label="Search branches" /></div>
      {visible.length ? <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{visible.map(branch => <article key={branch.id} className="rounded-xl border bg-background p-4">
        <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{branch.name}</h2><p className="mt-0.5 font-mono text-xs text-muted-foreground">{branch.code}</p></div><div className="flex flex-wrap justify-end gap-1"><Badge variant="outline">{branch.status}</Badge>{branch.code.startsWith('CRUSTOS-DEMO-V1-') && <Badge className="bg-amber-100 text-amber-900">Demo data</Badge>}</div></div>
        {branch.address && <p className="mt-3 text-xs text-muted-foreground">{branch.address}</p>}
        <p className="mt-3 text-sm"><span className="text-muted-foreground">Owner: </span>{branch.owner?.full_name || 'Not assigned'}</p>
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs"><span>Active staff <b>{branch.staff_count}</b></span><span>Production <b>{branch.production_orders}</b></span><span>In progress <b>{branch.in_progress_production}</b></span><span>Scheduled <b>{branch.scheduled_production}</b></span><span>Completed <b>{branch.completed_production}</b></span><span>Draft <b>{branch.draft_production}</b></span><span>Purchase orders <b>{branch.purchase_orders}</b></span></div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"><span>Known stock warnings <b>{branch.inventory.warning_count}</b></span><Badge variant="outline">{branch.inventory.setup_complete ? 'Inventory verified' : `${branch.inventory.unverified} unverified`}</Badge></div>
        <Button asChild size="sm" className="mt-4 w-full"><Link to={`/branches/${encodeURIComponent(branch.id)}/dashboard`}>View Dashboard</Link></Button>
      </article>)}</div> : <p className="py-8 text-center text-sm text-muted-foreground">No matching branches.</p>}
    </DashboardPanel>}
    <p className="text-xs text-muted-foreground">Recorded sales less recorded expenses is shown separately from gross margin and net profit. Reporting completeness is tracked independently of recorded sales. Inventory warning counts include reconciled balances only.</p>
  </main>;
}
