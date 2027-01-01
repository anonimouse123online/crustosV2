import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Clock3, LogIn, LogOut, Users } from 'lucide-react';
import { api } from '@/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/use-toast';
import { useAuth } from '@/lib/AuthContext';

const todayInManila = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

const timestampFormatter = new Intl.DateTimeFormat('en-PH', {
  timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short',
});

function formatTimestamp(value) {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : timestampFormatter.format(date);
}

function AttendanceRow({ record, showStaff }) {
  return (
    <Card className="min-w-0 border-border shadow-sm">
      <CardContent className="space-y-3 p-4">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            {showStaff && <p className="break-words font-semibold">{record.staff?.full_name || 'Staff account'}</p>}
            {showStaff && <p className="mt-0.5 break-all text-xs text-muted-foreground">{record.staff?.username || ''}</p>}
            <p className={`${showStaff ? 'mt-2' : ''} text-xs text-muted-foreground`}>{record.branch?.name || 'Assigned branch'}</p>
          </div>
          <Badge variant="outline" className={record.clock_out_at ? 'border-muted text-muted-foreground' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}>
            {record.clock_out_at ? 'Clocked out' : 'Clocked in'}
          </Badge>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">Clock in</p>
            <p className="mt-1 text-sm font-medium tabular-nums">{formatTimestamp(record.clock_in_at)}</p>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="text-xs text-muted-foreground">Clock out</p>
            <p className="mt-1 text-sm font-medium tabular-nums">{formatTimestamp(record.clock_out_at)}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function Attendance() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayInManila);
  const [branchId, setBranchId] = useState('');
  const isCashier = user?.role === 'cashier';
  const isAdmin = user?.role === 'admin';
  const title = isCashier ? 'My Attendance' : user?.role === 'owner' ? 'Staff Attendance' : 'Attendance';

  const mineQuery = useQuery({
    queryKey: ['attendance', 'mine', user?.id],
    queryFn: api.attendance.mine,
    enabled: isCashier,
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });
  const staffQuery = useQuery({
    queryKey: ['attendance', 'staff', user?.id, date, isAdmin ? branchId : 'own-branch'],
    queryFn: () => api.attendance.staff({ date, ...(isAdmin && branchId ? { branchId } : {}) }),
    enabled: !isCashier && ['admin', 'owner'].includes(user?.role),
    refetchOnWindowFocus: true,
  });
  const branchesQuery = useQuery({
    queryKey: ['attendance-branches', user?.id],
    queryFn: () => api.entities.Branch.list('name', 500),
    enabled: isAdmin,
  });
  const clockMutation = useMutation({
    mutationFn: direction => direction === 'in' ? api.attendance.clockIn() : api.attendance.clockOut(),
    onSuccess: (record, direction) => {
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'mine', user?.id] });
      const timestamp = direction === 'in' ? record.clock_in_at : record.clock_out_at;
      toast({
        title: direction === 'in' ? 'Clocked in' : 'Clocked out',
        description: `Recorded at ${formatTimestamp(timestamp)}.`,
      });
    },
    onError: error => toast({
      title: 'Attendance action could not be saved',
      description: error?.message || 'Please refresh and try again.',
      variant: 'destructive',
    }),
  });

  if (isCashier) {
    const attendance = mineQuery.data;
    const openRecord = attendance?.open_record;
    const todayRecords = attendance?.records || [];
    return (
      <main className="mx-auto w-full max-w-4xl min-w-0 space-y-5">
        <header>
          <h1 className="font-sora text-xl font-bold tracking-tight md:text-2xl">My Attendance</h1>
          <p className="mt-1 text-sm text-muted-foreground">Clock in and out for your own account. Times use Asia/Manila.</p>
        </header>

        {mineQuery.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Could not load your attendance. {mineQuery.error?.message}</p>}

        <Card className="border-border shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span>Today’s status</span>
              <span className="text-sm font-normal text-muted-foreground">{attendance?.date || todayInManila()}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {mineQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading attendance…</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-full ${openRecord ? 'bg-emerald-100 text-emerald-700' : 'bg-muted text-muted-foreground'}`}>
                    <Clock3 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{openRecord ? 'Currently clocked in' : 'Not clocked in'}</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {openRecord ? `Started ${formatTimestamp(openRecord.clock_in_at)}` : 'Choose Clock In when you are ready to start work.'}
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  className="min-h-12 w-full text-base sm:w-auto"
                  variant={openRecord ? 'destructive' : 'default'}
                  disabled={clockMutation.isPending || mineQuery.isLoading}
                  onClick={() => clockMutation.mutate(openRecord ? 'out' : 'in')}
                >
                  {openRecord ? <LogOut aria-hidden="true" /> : <LogIn aria-hidden="true" />}
                  {clockMutation.isPending ? 'Saving…' : openRecord ? 'Clock Out' : 'Clock In'}
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        <section className="space-y-3" aria-labelledby="my-attendance-history-heading">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            <h2 id="my-attendance-history-heading" className="text-sm font-semibold">Today’s recorded times</h2>
          </div>
          {todayRecords.length ? (
            <div className="space-y-3">{todayRecords.map(record => <AttendanceRow key={record.id} record={record} />)}</div>
          ) : !mineQuery.isLoading ? (
            <Card className="border-dashed shadow-none"><CardContent className="p-5 text-center text-sm text-muted-foreground">No attendance times recorded today yet.</CardContent></Card>
          ) : null}
        </section>
      </main>
    );
  }

  const records = staffQuery.data?.records || [];
  return (
    <main className="mx-auto w-full max-w-5xl min-w-0 space-y-5">
      <header>
        <h1 className="font-sora text-xl font-bold tracking-tight md:text-2xl">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isAdmin ? 'View attendance across branches.' : 'View attendance for staff assigned to your branch.'} Staff clock themselves in and out.
        </p>
      </header>

      <Card className="border-border shadow-sm">
        <CardContent className={`grid grid-cols-1 gap-3 p-4 ${isAdmin ? 'sm:grid-cols-2' : 'sm:max-w-sm'}`}>
          <div className="space-y-2">
            <Label htmlFor="attendance-date">Date</Label>
            <Input id="attendance-date" type="date" value={date} onChange={event => setDate(event.target.value)} className="min-h-11 text-base" />
          </div>
          {isAdmin && (
            <div className="space-y-2">
              <Label htmlFor="attendance-branch">Branch</Label>
              <select
                id="attendance-branch"
                value={branchId}
                onChange={event => setBranchId(event.target.value)}
                className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-base shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">All branches</option>
                {(branchesQuery.data || []).map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </div>
          )}
        </CardContent>
      </Card>

      {staffQuery.isError && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">Could not load attendance. {staffQuery.error?.message}</p>}
      <section className="space-y-3" aria-labelledby="staff-attendance-records-heading">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="staff-attendance-records-heading" className="flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />Attendance records</h2>
          {!staffQuery.isLoading && <p className="text-xs text-muted-foreground">{records.length} record{records.length === 1 ? '' : 's'}</p>}
        </div>
        {staffQuery.isLoading ? (
          <Card className="shadow-none"><CardContent className="p-5 text-sm text-muted-foreground">Loading attendance…</CardContent></Card>
        ) : records.length ? (
          <div className="space-y-3">{records.map(record => <AttendanceRow key={record.id} record={record} showStaff />)}</div>
        ) : (
          <Card className="border-dashed shadow-none"><CardContent className="p-5 text-center text-sm text-muted-foreground">No attendance records for this date and branch.</CardContent></Card>
        )}
      </section>
    </main>
  );
}
