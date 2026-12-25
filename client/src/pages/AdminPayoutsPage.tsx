import { useQuery, useMutation, useQueryClient, useIsMutating } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { MoneyChip, MoneyList, ReadGate, StaleReads, upToDate, useReturnFocus, type NamedRead } from "@/components/admin/money";
import { readState, Tile } from "@/components/admin/reads";
import { SearchBox } from "@/components/admin/table";
import { PageHeader } from "@/components/dash/PageHeader";
import { StatusChip } from "@/components/dash/StatusChip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChevronLeft, ChevronRight, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { fetchAllCoaches, fetchAllClients, fetchCoachClientHistory } from "@/lib/admin-utils";
import {
  clampMonth, dueWords, dateWords, localDay, methodWords, monthNotBegun, payoutAmount, periodWords, rupees, rupeesExact, writeFailure,
} from "@/lib/admin-money";
import {
  fetchCoachCommissions,
  fetchClientPayments,
  fetchCoachPayouts,
  upsertCoachPayout,
  calculateMonthlyCoachPayouts,
  calculatePayoutSummary,
} from "@/lib/admin-business-utils";
import type { PayoutWarnings } from "@/lib/admin-business-utils";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

// A payout on its way holds back the next, on whichever visit of the page it was sent.
const WRITE = ["admin-write", "payout"];

const countOf = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What the month's figures had to assume or leave out. */
function WarningsBanner({ warnings }: { warnings: PayoutWarnings }) {
  const { clientsWithoutHistory: assumed, clientsWithoutPackageDuration: left } = warnings;
  if (!assumed.length && !left.length) return null;

  return (
    <div role="note" aria-label="Check before paying" className="flex items-start gap-3 rounded-lg bg-warning-soft p-4 text-sm text-foreground">
      <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
      <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        <p className="font-semibold text-warning">Check before paying</p>
        {assumed.length > 0 && (
          <p>{countOf(assumed.length, "client")} without assignment history (their current coach is assumed): {assumed.join(", ")}</p>
        )}
        {left.length > 0 && (
          <p>{countOf(left.length, "client")} missing package duration (left out of these figures): {left.join(", ")}</p>
        )}
      </div>
    </div>
  );
}

export default function AdminPayoutsPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const returns = useReturnFocus();

  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1); // 1-12
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [activeTab, setActiveTab] = useState("monthly");
  const [historySearch, setHistorySearch] = useState("");
  const [historyFilter, setHistoryFilter] = useState("all");

  // Record payout dialog state
  const [payoutDialogOpen, setPayoutDialogOpen] = useState(false);
  const [selectedCoachForPayout, setSelectedCoachForPayout] = useState<any>(null);
  const [payoutMethod, setPayoutMethod] = useState("");
  const [payoutDate, setPayoutDate] = useState("");
  const [payoutNotes, setPayoutNotes] = useState("");
  const [payoutAmountOverride, setPayoutAmountOverride] = useState("");
  const opening = useRef(0);   // which opening of the dialog this is, so that a late success closes only its own

  // ---- Data fetching ----
  const coachesRead = useQuery({ queryKey: ["admin-coaches"], queryFn: fetchAllCoaches });
  const clientsRead = useQuery({ queryKey: ["admin-all-clients"], queryFn: fetchAllClients });
  const commissionsRead = useQuery({ queryKey: ["admin-commissions"], queryFn: fetchCoachCommissions });
  const paymentsRead = useQuery({ queryKey: ["admin-payments"], queryFn: fetchClientPayments });
  const historyRead = useQuery({ queryKey: ["admin-coach-history"], queryFn: fetchCoachClientHistory });
  const payoutsRead = useQuery({ queryKey: ["admin-payouts"], queryFn: fetchCoachPayouts });

  const { data: coaches = [] } = coachesRead;
  const { data: clients = [] } = clientsRead;
  const { data: commissions = [] } = commissionsRead;
  const { data: payments = [] } = paymentsRead;
  const { data: history = [] } = historyRead;
  const { data: allPayouts = [] } = payoutsRead;

  const reads = {
    coaches: { what: "coaches", read: coachesRead },
    clients: { what: "clients", read: clientsRead },
    commissions: { what: "commissions", read: commissionsRead },
    payments: { what: "payments", read: paymentsRead },
    history: { what: "coach history", read: historyRead },
    payouts: { what: "payouts", read: payoutsRead },
  } satisfies Record<string, NamedRead>;
  const monthReads = Object.values(reads);
  const historyReads = [reads.coaches, reads.payouts];
  const figures = monthReads.map((r) => r.read);
  const canRecord = upToDate(monthReads);

  // ---- Computed data ----
  const { results: monthlyPayouts, warnings } = useMemo(
    () => calculateMonthlyCoachPayouts(coaches, clients, payments, commissions, history, selectedMonth, selectedYear),
    [coaches, clients, payments, commissions, history, selectedMonth, selectedYear],
  );

  const payoutsForMonth = useMemo(
    () => allPayouts.filter((p: any) => p.payout_month === selectedMonth && p.payout_year === selectedYear),
    [allPayouts, selectedMonth, selectedYear],
  );

  const payoutByCoach = useMemo(
    () => new Map(payoutsForMonth.map((p: any) => [p.coach_id, p])),
    [payoutsForMonth],
  );

  const summary = useMemo(
    () => calculatePayoutSummary(monthlyPayouts, payoutsForMonth),
    [monthlyPayouts, payoutsForMonth],
  );

  // Merge calculated payouts with recorded payout status
  const coachPayoutRows = useMemo(() => {
    return monthlyPayouts
      .map((cp) => {
        const record = payoutByCoach.get(cp.coachId);
        return {
          ...cp,
          payoutRecord: record || null,
          status: record?.status || "pending",
        };
      })
      .sort((a, b) => b.commissionEarned - a.commissionEarned);
  }, [monthlyPayouts, payoutByCoach]);

  // Filtered history
  const filteredHistory = useMemo(() => {
    const coachMap = new Map(coaches.map((c: any) => [c.id, c]));
    let list = allPayouts.map((p: any) => {
      const coach = coachMap.get(p.coach_id);
      return {
        ...p,
        coachName: coach?.full_name || coach?.email || "Unknown",
      };
    });

    if (historyFilter !== "all") {
      list = list.filter((p: any) => p.status === historyFilter);
    }

    if (historySearch.trim()) {
      const q = historySearch.toLowerCase();
      list = list.filter((p: any) => (p.coachName || "").toLowerCase().includes(q));
    }

    return list;
  }, [allPayouts, coaches, historyFilter, historySearch]);

  // The opening of the dialog that is on the screen (0: closed), for a write that ends late, also after the page was left.
  const onScreen = useRef(0);
  onScreen.current = payoutDialogOpen ? opening.current : 0;
  useEffect(() => () => { onScreen.current = 0; }, []);
  const payoutBusy = useIsMutating({ mutationKey: WRITE }) > 0;

  // ---- Mutations ----
  const recordPayoutMutation = useMutation({
    mutationKey: WRITE,
    // The month goes with the call: one that waits for a connection must not take the month chosen since.
    mutationFn: (params: {
      opening: number;
      name?: string;
      month: number;
      year: number;
      coachId: string;
      grossAmount: number;
      commissionPercentage: number;
      commissionAmount: number;
      method?: string;
      date?: string;
      notes?: string;
    }) =>
      upsertCoachPayout(
        params.coachId,
        params.month,
        params.year,
        params.grossAmount,
        params.commissionPercentage,
        params.commissionAmount,
        "paid",
        params.method,
        params.date,
        params.notes,
      ),
    onSuccess: (_data, sent) => {
      toast({ title: "Payout recorded successfully", description: `${sent.name || "This coach"}, ${periodWords(sent.month, sent.year)}` });
      if (sent.opening !== opening.current) return;
      setPayoutAmountOverride("");   // so that the dialog can't send it again while it fades out
      setPayoutDialogOpen(false);
    },
    onError: (err: any, sent) => {
      toast(writeFailure(err, "payout", { name: sent.name, period: periodWords(sent.month, sent.year), open: onScreen.current === sent.opening }));
    },
    // After an error too: a write whose answer was lost may be in.
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-payouts"] });
    },
  });

  // ---- Handlers ----
  /** Every opening starts fresh, however the last one was closed, and with the day it is now. */
  function handleMarkAsPaid(row: any) {
    opening.current += 1;
    setSelectedCoachForPayout(row);
    setPayoutAmountOverride(String(Math.round(row.commissionEarned * 100) / 100));
    setPayoutMethod("");
    setPayoutDate(localDay());
    setPayoutNotes("");
    setPayoutDialogOpen(true);
  }

  function handlePrevMonth() {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear(selectedYear - 1);
    } else {
      setSelectedMonth(selectedMonth - 1);
    }
  }

  function handleYear(year: number) {
    setSelectedYear(year);
    setSelectedMonth(clampMonth(selectedMonth, year));
  }

  function handleNextMonth() {
    if (atLatestMonth) return;

    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear(selectedYear + 1);
    } else {
      setSelectedMonth(selectedMonth + 1);
    }
  }

  // This month, or one after it: the month after would not have begun.
  const atLatestMonth = monthNotBegun(selectedMonth === 12 ? 1 : selectedMonth + 1, selectedMonth === 12 ? selectedYear + 1 : selectedYear, now);
  const notBegun = monthNotBegun(selectedMonth, selectedYear, now);

  // Build year options (2024 to current year)
  const yearOptions = [];
  for (let y = 2024; y <= now.getFullYear(); y++) {
    yearOptions.push(y);
  }

  // Build month options (cap at current month if current year is selected)
  const monthOptions = MONTH_NAMES.map((name, i) => ({ value: i + 1, label: name })).filter(
    (m) => selectedYear < now.getFullYear() || m.value <= now.getMonth() + 1,
  );

  const paidCount = payoutsForMonth.filter((p: any) => p.status === "paid").length;
  const period = periodWords(selectedMonth, selectedYear);
  const earning = coachPayoutRows.filter((r) => r.commissionEarned > 0).length;
  const coachesWithEarnings = `${earning} ${earning === 1 ? "coach" : "coaches"} with earnings`;
  const tabClass = "min-h-11 sm:min-h-9";

  const payoutState = (row: any) => {
    const record = row.payoutRecord;
    if (!record && row.commissionEarned === 0) return <StatusChip tone="neutral" label="Nothing due" />;
    return (
      <>
        <MoneyChip status={row.status} />
        {row.status === "paid" && record && (
          <span className="mt-1 block text-xs text-muted-foreground">
            {rupeesExact(parseFloat(record.commission_amount || 0))} &middot; {methodWords(record.payment_method)} &middot; {dateWords(record.payment_date)}
          </span>
        )}
      </>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Payouts" subtitle={`Payout for ${period} is due by ${dueWords(selectedMonth, selectedYear)}`} />
      <StaleReads reads={monthReads} />

      {readState(figures).status === "ready" && <WarningsBanner warnings={warnings} />}

      {/* Month/Year Selector */}
      <div className="flex items-center gap-2">
        <Button type="button" variant="secondary" size="icon" className="shrink-0" onClick={handlePrevMonth} aria-label="Previous month">
          <ChevronLeft aria-hidden />
        </Button>
        <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}>
          <SelectTrigger aria-label="Month" className="w-[140px] rounded-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {monthOptions.map((m) => (
              <SelectItem key={m.value} value={String(m.value)}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={String(selectedYear)} onValueChange={(v) => handleYear(Number(v))}>
          <SelectTrigger aria-label="Year" className="w-[100px] rounded-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {yearOptions.map((y) => (
              <SelectItem key={y} value={String(y)}>
                {y}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="button" variant="secondary" size="icon" className="shrink-0" onClick={handleNextMonth} disabled={atLatestMonth} aria-label="Next month">
          <ChevronRight aria-hidden />
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Tile label="Payable" reads={figures} value={() => rupees(summary.totalPayable)} caption={() => coachesWithEarnings} />
        <Tile label="Paid out" reads={figures} value={() => rupees(summary.totalPaidOut)} caption={() => `${countOf(paidCount, "payout")} completed`} />
        <Tile label="Pending" reads={figures} value={() => rupees(summary.totalPending)} caption={() => period} />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid h-auto w-full max-w-sm grid-cols-2">
          <TabsTrigger value="monthly" className={tabClass}>Monthly payouts</TabsTrigger>
          <TabsTrigger value="history" className={tabClass}>Payout history</TabsTrigger>
        </TabsList>

        {/* ================================================================ */}
        {/* MONTHLY PAYOUTS TAB */}
        {/* ================================================================ */}
        <TabsContent value="monthly" className="mt-6 space-y-3">
          <div>
            <h2 className="font-display text-lg font-medium">{period} payouts</h2>
            <p className="text-xs text-muted-foreground">Monthly gross is this month's share of each client's deal, whether or not the client has paid it yet.</p>
          </div>
          <ReadGate reads={monthReads} label="the payouts">
            {() => (
              <MoneyList
                label={`${period} payouts`} rows={coachPayoutRows} rowKey={(row: any) => row.coachId} empty="No coaches found" minWidth={680}
                name={{
                  head: "Coach",
                  cell: (row: any) => (
                    <>
                      <span className="block font-semibold">{row.coachName}</span>
                      <span className="block text-xs text-muted-foreground">{countOf(row.totalClients, "client")} this month</span>
                    </>
                  ),
                }}
                columns={[
                  { head: "Commission", numeric: true, cell: (row: any) => (commissions.some((c: any) => c.coach_id === row.coachId) ? `${row.commissionPercentage}%` : "Not set") },
                  { head: "Monthly gross", numeric: true, cell: (row: any) => rupees(row.monthlyGross) },
                  { head: "Commission earned", numeric: true, cell: (row: any) => <span className="font-semibold">{rupees(row.commissionEarned)}</span> },
                  { head: "Status", cell: payoutState },
                ]}
                actions={(row: any) => !notBegun && row.commissionEarned > 0 && row.status !== "paid" && (
                  <Button type="button" variant="secondary" size="sm" className="min-h-11 lg:min-h-9" disabled={!canRecord} onClick={() => { returns.remember(); handleMarkAsPaid(row); }} aria-label={`Mark as paid: ${row.coachName}`}>
                    Mark as paid
                  </Button>
                )}
              />
            )}
          </ReadGate>
        </TabsContent>

        {/* ================================================================ */}
        {/* PAYOUT HISTORY TAB */}
        {/* ================================================================ */}
        <TabsContent value="history" className="mt-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <SearchBox value={historySearch} onChange={setHistorySearch} label="Search by coach name" className="sm:max-w-sm" />
            <Select value={historyFilter} onValueChange={setHistoryFilter}>
              <SelectTrigger aria-label="Status" className="rounded-full sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <ReadGate reads={historyReads} label="the payout history">
            {() => (
              <MoneyList
                label="Payout history" rows={filteredHistory} rowKey={(r: any) => r.id} empty="No payout records found" tableFrom={1280} minWidth={860}
                name={{ head: "Coach", cell: (r: any) => <span className="font-semibold">{r.coachName}</span> }}
                columns={[
                  { head: "Period", cell: (r: any) => periodWords(r.payout_month, r.payout_year) },
                  { head: "Monthly gross", numeric: true, cell: (r: any) => rupeesExact(parseFloat(r.gross_amount || 0)) },
                  { head: "Commission", numeric: true, cell: (r: any) => `${parseFloat(r.commission_percentage || 0)}%` },
                  { head: "Amount", numeric: true, cell: (r: any) => <span className="font-semibold">{rupeesExact(parseFloat(r.commission_amount || 0))}</span> },
                  { head: "Method", cell: (r: any) => methodWords(r.payment_method) },
                  { head: "Date paid", cell: (r: any) => dateWords(r.payment_date) },
                  { head: "Status", cell: (r: any) => <MoneyChip status={r.status} /> },
                ]}
              />
            )}
          </ReadGate>
        </TabsContent>
      </Tabs>

      {/* ================================================================ */}
      {/* RECORD PAYOUT DIALOG */}
      {/* ================================================================ */}
      <Dialog open={payoutDialogOpen} onOpenChange={setPayoutDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={returns.onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>Record Payout</DialogTitle>
            <DialogDescription>
              {selectedCoachForPayout?.coachName} — {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-muted-foreground">Monthly Gross (Deal Portion)</span>
                <p className="font-semibold">{rupeesExact(selectedCoachForPayout?.monthlyGross || 0)}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Commission Rate</span>
                <p className="font-semibold">{selectedCoachForPayout?.commissionPercentage || 0}%</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="payout-amount">Payout Amount (INR)</Label>
              <Input
                type="number"
                value={payoutAmountOverride}
                onChange={(e) => setPayoutAmountOverride(e.target.value)}
                id="payout-amount" placeholder="Commission amount"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payout-method">Payment Method</Label>
              <Select value={payoutMethod} onValueChange={setPayoutMethod}>
                <SelectTrigger id="payout-method">
                  <SelectValue placeholder="Select method" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                  <SelectItem value="upi">UPI</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="payout-date">Payment Date</Label>
              <Input
                id="payout-date" type="date"
                value={payoutDate}
                onChange={(e) => setPayoutDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payout-notes">Notes (optional)</Label>
              <Input
                value={payoutNotes}
                onChange={(e) => setPayoutNotes(e.target.value)}
                id="payout-notes" placeholder="Any notes about this payout"
              />
            </div>
          </div>
          {payoutDialogOpen && payoutBusy && !(recordPayoutMutation.isPending && recordPayoutMutation.variables?.opening === opening.current) && (
            <p role="status" className="text-sm text-muted-foreground">Another payout is still being saved.</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayoutDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!selectedCoachForPayout || monthNotBegun(selectedMonth, selectedYear)) return;
                const amount = payoutAmount(payoutAmountOverride);
                if (amount === null) {
                  toast({ title: "Enter an amount of 0 or more", variant: "destructive" });
                  return;
                }
                if (queryClient.isMutating({ mutationKey: WRITE })) return;   // two presses before the button has changed
                recordPayoutMutation.mutate({
                  opening: opening.current,
                  name: selectedCoachForPayout.coachName,
                  month: selectedMonth,
                  year: selectedYear,
                  coachId: selectedCoachForPayout.coachId,
                  grossAmount: selectedCoachForPayout.monthlyGross,
                  commissionPercentage: selectedCoachForPayout.commissionPercentage,
                  commissionAmount: amount,
                  method: payoutMethod || undefined,
                  date: payoutDate || undefined,
                  notes: payoutNotes || undefined,
                });
              }}
              disabled={!payoutDialogOpen || recordPayoutMutation.isPending || payoutBusy || !payoutAmountOverride || !canRecord}
            >
              {recordPayoutMutation.isPending && recordPayoutMutation.variables?.opening === opening.current ? "Recording..." : "Record Payout"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
