import { useQuery, useMutation, useQueryClient, useIsMutating } from "@tanstack/react-query";
import { useMemo, useState, useCallback, useRef, useEffect } from "react";
import { MoneyChip, MoneyList, ReadGate, StaleReads, upToDate, useReturnFocus, type NamedRead } from "@/components/admin/money";
import { StackedBar } from "@/components/admin/charts";
import { Tile } from "@/components/admin/reads";
import { SearchBox } from "@/components/admin/table";
import { PageHeader } from "@/components/dash/PageHeader";
import { CARD, OverviewCard } from "@/components/overview/OverviewCard";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IndianRupee, Plus, Pencil, Eye, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { fetchAllCoaches, fetchAllClients } from "@/lib/admin-utils";
import { dateWords, localDay, methodWords, paymentParts, rupees, rupeesExact, STATUS_NOT_UPDATED, writeFailure } from "@/lib/admin-money";
import {
  fetchCoachCommissions,
  upsertCoachCommission,
  fetchClientPayments,
  upsertClientPayment,
  fetchPaymentTransactions,
  addPaymentTransaction,
  deletePaymentTransaction,
  calculateFinancialSummary,
  calculateCoachEarnings,
  fetchTransactionsForPayment,
} from "@/lib/admin-business-utils";


const PART_FILL: Record<string, string> = {
  paid: "bg-success", partial: "bg-warning", pending: "bg-muted-foreground", overdue: "bg-danger", no_deal: "bg-muted-foreground/30",
};

// One key for each kind of write: one that is on its way holds back the next, on whichever visit of the page it was sent.
const WRITES = {
  deal: ["admin-write", "deal amount"],
  payment: ["admin-write", "payment"],
  commission: ["admin-write", "commission"],
  delete: ["admin-write", "delete"],
};

/** Why a dialog's button waits for a write another dialog sent. */
const StillSaving = ({ what }: { what: string }) => <p role="status" className="text-sm text-muted-foreground">Another {what} is still being saved.</p>;

const countOf = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const nameOf = (person: any): string => person?.full_name || person?.email || "–";

export default function AdminBusinessPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const returns = useReturnFocus();

  // ---- Data fetching ----
  const coachesRead = useQuery({ queryKey: ["admin-coaches"], queryFn: fetchAllCoaches });
  const clientsRead = useQuery({ queryKey: ["admin-all-clients"], queryFn: fetchAllClients });
  const commissionsRead = useQuery({ queryKey: ["admin-commissions"], queryFn: fetchCoachCommissions });
  const paymentsRead = useQuery({ queryKey: ["admin-payments"], queryFn: fetchClientPayments });
  const transactionsRead = useQuery({ queryKey: ["admin-transactions"], queryFn: fetchPaymentTransactions });

  const { data: coaches = [] } = coachesRead;
  const { data: clients = [] } = clientsRead;
  const { data: commissions = [] } = commissionsRead;
  const { data: payments = [] } = paymentsRead;
  const { data: transactions = [] } = transactionsRead;

  const reads = {
    coaches: { what: "coaches", read: coachesRead },
    clients: { what: "clients", read: clientsRead },
    commissions: { what: "commissions", read: commissionsRead },
    payments: { what: "payments", read: paymentsRead },
    transactions: { what: "transactions", read: transactionsRead },
  } satisfies Record<string, NamedRead>;
  const breakdownReads = [reads.clients, reads.payments];
  const recentReads = [reads.clients, reads.payments, reads.transactions];
  const paymentReads = [reads.coaches, ...recentReads];
  const allReads = Object.values(reads);
  const canPay = upToDate(paymentReads);
  const canSetCommission = upToDate(allReads);

  // ---- State ----
  const [activeTab, setActiveTab] = useState("overview");
  const [paymentSearch, setPaymentSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [commissionSearch, setCommissionSearch] = useState("");

  // Dialog states
  const [setAmountDialogOpen, setSetAmountDialogOpen] = useState(false);
  const [selectedClientForAmount, setSelectedClientForAmount] = useState<any>(null);
  const [amountInput, setAmountInput] = useState("");
  const [amountNotes, setAmountNotes] = useState("");

  const [recordPaymentDialogOpen, setRecordPaymentDialogOpen] = useState(false);
  const [selectedPaymentForTransaction, setSelectedPaymentForTransaction] = useState<any>(null);
  const [transactionAmount, setTransactionAmount] = useState("");
  const [transactionDate, setTransactionDate] = useState("");
  const [transactionMethod, setTransactionMethod] = useState("");
  const [transactionNotes, setTransactionNotes] = useState("");

  const [commissionDialogOpen, setCommissionDialogOpen] = useState(false);
  const [selectedCoachForCommission, setSelectedCoachForCommission] = useState<any>(null);
  const [commissionInput, setCommissionInput] = useState("");

  // Which opening of each dialog this is, so that a late success closes only the dialog that sent it.
  const amountOpening = useRef(0);
  const paymentOpening = useRef(0);
  const commissionOpening = useRef(0);

  const [viewTransactionsDialogOpen, setViewTransactionsDialogOpen] = useState(false);
  const [viewingPayment, setViewingPayment] = useState<any>(null);
  const [viewingTransactions, setViewingTransactions] = useState<any[]>([]);
  const [loadingTransactions, setLoadingTransactions] = useState(false);
  const [historyFailed, setHistoryFailed] = useState(false);
  const historyAsked = useRef(0);

  // The transaction last asked about (kept while the question closes), whether it is still being asked, and the button that asked.
  const [deleting, setDeleting] = useState<any>(null);
  const [asking, setAsking] = useState(false);
  const toDelete = useRef<any>(null);   // taken by the first "Delete", so that a second press finds nothing
  const deleteAsker = useRef<HTMLElement | null>(null);

  // ---- Computed data ----
  const summary = useMemo(
    () => calculateFinancialSummary(clients, payments, transactions, commissions),
    [clients, payments, transactions, commissions],
  );

  const coachEarnings = useMemo(
    () => calculateCoachEarnings(coaches, clients, payments, transactions, commissions),
    [coaches, clients, payments, transactions, commissions],
  );

  // Maps for quick lookups
  const clientMap = useMemo(() => new Map(clients.map((c: any) => [c.id, c])), [clients]);
  const coachMap = useMemo(() => new Map(coaches.map((c: any) => [c.id, c])), [coaches]);
  const paymentByClient = useMemo(() => new Map(payments.map((p: any) => [p.client_id, p])), [payments]);
  const commissionByCoach = useMemo(() => new Map(commissions.map((c: any) => [c.coach_id, c])), [commissions]);

  // Transactions grouped by payment
  const transactionsByPayment = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of transactions) {
      const current = map.get(t.client_payment_id) || 0;
      map.set(t.client_payment_id, current + parseFloat(t.amount || 0));
    }
    return map;
  }, [transactions]);

  // ---- Filtered client payments ----
  const filteredPaymentClients = useMemo(() => {
    // Show all clients that have a payment record OR all clients if search is active
    let list = clients.map((client: any) => {
      const payment = paymentByClient.get(client.id);
      const coach = client.coach_id ? coachMap.get(client.coach_id) : null;
      const totalPaid = payment ? (transactionsByPayment.get(payment.id) || 0) : 0;
      const totalAmount = payment ? parseFloat(payment.total_amount || 0) : 0;

      return {
        ...client,
        coachName: coach?.full_name || coach?.email || (client.coach_id ? "Unknown" : "Unassigned"),
        payment,
        totalAmount,
        totalPaid,
        pending: totalAmount - totalPaid,
        status: payment?.payment_status || "no_deal",
      };
    });

    // Filter by status
    if (paymentFilter === "paid") list = list.filter((c: any) => c.status === "paid");
    else if (paymentFilter === "partial") list = list.filter((c: any) => c.status === "partial");
    else if (paymentFilter === "pending") list = list.filter((c: any) => c.status === "pending");
    else if (paymentFilter === "no_deal") list = list.filter((c: any) => c.status === "no_deal");

    // Search
    if (paymentSearch.trim()) {
      const q = paymentSearch.toLowerCase();
      list = list.filter(
        (c: any) =>
          (c.full_name || "").toLowerCase().includes(q) ||
          (c.email || "").toLowerCase().includes(q) ||
          (c.coachName || "").toLowerCase().includes(q),
      );
    }

    return list;
  }, [clients, paymentByClient, coachMap, transactionsByPayment, paymentFilter, paymentSearch]);

  // ---- Filtered coaches for commission tab ----
  const filteredCoaches = useMemo(() => {
    let list = coachEarnings;
    if (commissionSearch.trim()) {
      const q = commissionSearch.toLowerCase();
      list = list.filter((c: any) => (c.coachName || "").toLowerCase().includes(q));
    }
    return list;
  }, [coachEarnings, commissionSearch]);

  // What is on the screen, for a write that ends late, also after the page was left: each dialog's opening (0: closed), and whose history.
  const onScreen = useRef({ deal: 0, payment: 0, commission: 0, history: "" });
  onScreen.current = {
    deal: setAmountDialogOpen ? amountOpening.current : 0,
    payment: recordPaymentDialogOpen ? paymentOpening.current : 0,
    commission: commissionDialogOpen ? commissionOpening.current : 0,
    history: viewTransactionsDialogOpen ? viewingPayment?.id ?? "" : "",
  };
  useEffect(() => () => { onScreen.current = { deal: 0, payment: 0, commission: 0, history: "" }; }, []);

  const dealBusy = useIsMutating({ mutationKey: WRITES.deal }) > 0;
  const paymentBusy = useIsMutating({ mutationKey: WRITES.payment }) > 0;
  const commissionBusy = useIsMutating({ mutationKey: WRITES.commission }) > 0;
  const deleteBusy = useIsMutating({ mutationKey: WRITES.delete }) > 0;

  // ---- Mutations ----
  // Each reads its figures again however it ends: a write whose answer was lost may be in.
  const setAmountMutation = useMutation({
    mutationKey: WRITES.deal,
    mutationFn: ({ clientId, amount, notes }: { opening: number; name?: string; clientId: string; amount: number; notes?: string }) =>
      upsertClientPayment(clientId, amount, notes),
    onSuccess: ({ statusUpdated }, sent) => {
      toast(statusUpdated ? { title: "Deal amount set successfully" } : { title: "Deal amount saved", description: STATUS_NOT_UPDATED });
      if (sent.opening !== amountOpening.current) return;
      setAmountInput("");   // so that the dialog can't send it again while it fades out
      setSetAmountDialogOpen(false);
    },
    onError: (err: any, sent) => {
      toast(writeFailure(err, "deal amount", { name: sent.name, open: onScreen.current.deal === sent.opening }));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-payments"] });
    },
  });

  const recordTransactionMutation = useMutation({
    mutationKey: WRITES.payment,
    mutationFn: ({
      paymentId,
      amount,
      date,
      method,
      notes,
    }: {
      opening: number;
      name?: string;
      paymentId: string;
      amount: number;
      date: string;
      method?: string;
      notes?: string;
    }) => addPaymentTransaction(paymentId, amount, date, method, notes),
    onSuccess: ({ statusUpdated }, sent) => {
      const said = `${sent.name || "This client"}, ${rupeesExact(sent.amount)}`;
      toast(statusUpdated ? { title: "Payment recorded successfully", description: said } : { title: "Payment recorded", description: `${said}. ${STATUS_NOT_UPDATED}` });
      if (sent.opening !== paymentOpening.current) return;
      setTransactionAmount("");
      setRecordPaymentDialogOpen(false);
    },
    onError: (err: any, sent) => {
      toast(writeFailure(err, "payment", { name: sent.name, open: onScreen.current.payment === sent.opening }));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-payments"] });
      queryClient.invalidateQueries({ queryKey: ["admin-transactions"] });
    },
  });

  const setCommissionMutation = useMutation({
    mutationKey: WRITES.commission,
    mutationFn: ({ coachId, percentage }: { opening: number; name?: string; coachId: string; percentage: number }) =>
      upsertCoachCommission(coachId, percentage),
    onSuccess: (_data, sent) => {
      toast({ title: "Commission updated successfully" });
      if (sent.opening !== commissionOpening.current) return;
      setCommissionInput("");
      setCommissionDialogOpen(false);
    },
    onError: (err: any, sent) => {
      toast(writeFailure(err, "commission", { name: sent.name, open: onScreen.current.commission === sent.opening }));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-commissions"] });
    },
  });

  const deleteTransactionMutation = useMutation({
    mutationKey: WRITES.delete,
    mutationFn: ({ transactionId, paymentId }: { name?: string; amount: number; transactionId: string; paymentId: string }) =>
      deletePaymentTransaction(transactionId, paymentId),
    onSuccess: ({ statusUpdated }, sent) => {
      const said = `${sent.name || "This client"}, ${rupeesExact(sent.amount)}`;
      toast({ title: "Transaction deleted", description: statusUpdated ? said : `${said}. ${STATUS_NOT_UPDATED}` });
    },
    onError: (err: any, sent) => {
      toast(writeFailure(err, "delete", { name: sent.name, open: onScreen.current.history === sent.paymentId }));
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-payments"] });
      queryClient.invalidateQueries({ queryKey: ["admin-transactions"] });
    },
  });

  // ---- Handlers ----
  // Every opening of a dialog starts fresh, however the last one was closed, and with the day it is now.
  function handleSetAmount(client: any) {
    amountOpening.current += 1;
    setSelectedClientForAmount(client);
    const existing = paymentByClient.get(client.id);
    setAmountInput(existing ? String(parseFloat(existing.total_amount)) : "");
    setAmountNotes(existing?.notes || "");
    setSetAmountDialogOpen(true);
  }

  function handleRecordPayment(client: any) {
    const payment = paymentByClient.get(client.id);
    if (!payment) {
      toast({ title: "Set deal amount first", variant: "destructive" });
      return;
    }
    paymentOpening.current += 1;
    setSelectedPaymentForTransaction({ ...payment, clientName: client.full_name || client.email });
    setTransactionAmount("");
    setTransactionDate(localDay());
    setTransactionMethod("");
    setTransactionNotes("");
    setRecordPaymentDialogOpen(true);
  }

  function handleSetCommission(coach: any) {
    commissionOpening.current += 1;
    setSelectedCoachForCommission(coach);
    const existing = commissionByCoach.get(coach.coachId);
    setCommissionInput(existing ? String(parseFloat(existing.commission_percentage)) : String(coach.commissionPercentage || ""));
    setCommissionDialogOpen(true);
  }

  // What is shown stays until the answer is here: read this way, an open history neither flashes nor loses the focus.
  const readHistory = useCallback(async (payment: any) => {
    const asked = ++historyAsked.current;   // an earlier answer that comes late is not this dialog's
    try {
      const txns = await fetchTransactionsForPayment(payment.id);
      if (asked !== historyAsked.current) return;
      setViewingTransactions(txns);
      setHistoryFailed(false);
    } catch {
      if (asked !== historyAsked.current) return;
      setViewingTransactions([]);
      setHistoryFailed(true);
    } finally {
      if (asked === historyAsked.current) setLoadingTransactions(false);
    }
  }, []);

  const handleViewTransactions = useCallback((payment: any) => {
    setViewingPayment(payment);
    setLoadingTransactions(true);
    setHistoryFailed(false);
    setViewTransactionsDialogOpen(true);
    return readHistory(payment);
  }, [readHistory]);

  // An open history follows the transactions: a payment or a delete that ended late, also one sent on an earlier visit of the page.
  useEffect(() => {
    if (viewTransactionsDialogOpen && viewingPayment) void readHistory(viewingPayment);
  }, [transactionsRead.data, transactionsRead.isError]);   // not when it is opened: that reads it itself

  // ---- What is shown ----
  // The dialog's deal and status as they are now, not as they were when it was opened.
  const viewed = viewingPayment && (payments.find((p: any) => p.id === viewingPayment.id) ?? viewingPayment);
  const viewedClient = viewed ? nameOf(clientMap.get(viewed.client_id)) : "";
  const viewedPaid = viewingTransactions.reduce((s: number, t: any) => s + parseFloat(t.amount), 0);
  const remaining = viewed ? Math.round((parseFloat(viewed.total_amount) - viewedPaid) * 100) / 100 : 0;
  const commissionWords = (coach: any) => (commissionByCoach.has(coach.coachId) ? `${coach.commissionPercentage}%` : "Not set");

  const coachColumn = { head: "Coach", cell: (c: any) => <span className="font-semibold">{c.coachName}</span> };

  const recent = transactions.slice(0, 10).map((t: any) => {
    const payment = payments.find((p: any) => p.id === t.client_payment_id);
    return { ...t, client: nameOf(payment ? clientMap.get(payment.client_id) : null) };
  });

  const paymentActions = (client: any) => {
    const who = client.full_name || client.email;
    const amountWords = client.payment ? "Edit deal amount" : "Set deal amount";
    return (
      <>
        <Button type="button" variant="secondary" size="icon" disabled={!canPay} onClick={() => { returns.remember(); handleSetAmount(client); }} title={amountWords} aria-label={`${amountWords} for ${who}`}>
          {client.payment ? <Pencil aria-hidden /> : <Plus aria-hidden />}
        </Button>
        {client.payment && (
          <>
            <Button type="button" variant="secondary" size="icon" disabled={!canPay} onClick={() => { returns.remember(); handleRecordPayment(client); }} title="Record payment" aria-label={`Record payment from ${who}`}>
              <IndianRupee aria-hidden />
            </Button>
            <Button type="button" variant="secondary" size="icon" onClick={() => { returns.remember(); handleViewTransactions(client.payment); }} title="View transactions" aria-label={`View transactions of ${who}`}>
              <Eye aria-hidden />
            </Button>
          </>
        )}
      </>
    );
  };

  const tabClass = "min-h-11 sm:min-h-9";

  return (
    <div className="space-y-6">
      <PageHeader title="Business" subtitle="Client payments, coach commissions and revenue" />
      <StaleReads reads={allReads} />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="grid h-auto w-full max-w-md grid-cols-3">
          <TabsTrigger value="overview" className={tabClass}>Overview</TabsTrigger>
          <TabsTrigger value="payments" className={tabClass}>Payments</TabsTrigger>
          <TabsTrigger value="commissions" className={tabClass}>Commissions</TabsTrigger>
        </TabsList>

        {/* ================================================================ */}
        {/* OVERVIEW TAB */}
        {/* ================================================================ */}
        <TabsContent value="overview" className="mt-6 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Tile label="Revenue" reads={[paymentsRead]} value={() => rupees(summary.totalRevenue)} caption={() => countOf(payments.length, "client deal")} />
            <Tile
              label="Collected"
              reads={[paymentsRead, transactionsRead]}
              value={() => rupees(summary.totalCollected)}
              caption={() => (summary.totalRevenue > 0 ? `${((summary.totalCollected / summary.totalRevenue) * 100).toFixed(0)}% of revenue` : "No deals yet")}
            />
            <Tile
              label="Pending"
              reads={[paymentsRead, transactionsRead]}
              value={() => rupees(summary.totalPending)}
              caption={() => `${summary.partialCount} partly paid · ${summary.pendingCount} pending`}
            />
            <Tile
              label="Coach commissions"
              reads={[clientsRead, paymentsRead, transactionsRead, commissionsRead]}
              value={() => rupees(summary.totalCommissions)}
              caption={() => `Of money collected · net ${rupees(summary.netRevenue)}`}
            />
          </div>

          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <ReadGate reads={breakdownReads} label="the payment statuses">
              {() => (
                <OverviewCard title="Payment status breakdown" note="Every deal by its status, and clients with no deal">
                  <StackedBar parts={paymentParts(clients, payments).map((p) => ({ ...p, fill: PART_FILL[p.status] ?? "bg-foreground" }))} />
                </OverviewCard>
              )}
            </ReadGate>
            <ReadGate reads={allReads} label="the coach earnings">
              {() => (
                <OverviewCard title="Coach earnings" note="Commission on what each coach's current clients have paid">
                  <MoneyList
                    inCard label="Coach earnings" rows={coachEarnings} rowKey={(c: any) => c.coachId} empty="No coaches found" minWidth={480}
                    name={coachColumn}
                    columns={[
                      { head: "Commission", numeric: true, cell: commissionWords },
                      { head: "Clients", numeric: true, cell: (c: any) => c.totalClients },
                      { head: "Collected", numeric: true, cell: (c: any) => rupees(c.totalCollected) },
                      { head: "Earned", numeric: true, cell: (c: any) => rupees(c.commissionEarned) },
                    ]}
                  />
                </OverviewCard>
              )}
            </ReadGate>
          </div>

          <ReadGate reads={recentReads} label="the recent transactions">
            {() => (
              <OverviewCard title="Recent transactions" note="The latest 10, newest first">
                <MoneyList
                  inCard label="Recent transactions" rows={recent} rowKey={(t: any) => t.id} empty="No transactions recorded yet"
                  name={{ head: "Client", cell: (t: any) => <span className="font-semibold">{t.client}</span> }}
                  columns={[
                    { head: "Date", cell: (t: any) => dateWords(t.payment_date) },
                    { head: "Amount", numeric: true, cell: (t: any) => rupeesExact(parseFloat(t.amount)) },
                    { head: "Method", cell: (t: any) => methodWords(t.payment_method) },
                    { head: "Notes", cell: (t: any) => <span className="text-muted-foreground">{t.notes || "–"}</span> },
                  ]}
                />
              </OverviewCard>
            )}
          </ReadGate>
        </TabsContent>

        {/* ================================================================ */}
        {/* PAYMENTS TAB */}
        {/* ================================================================ */}
        <TabsContent value="payments" className="mt-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <SearchBox value={paymentSearch} onChange={setPaymentSearch} label="Search by client, email or coach" className="sm:max-w-sm" />
            <Select value={paymentFilter} onValueChange={setPaymentFilter}>
              <SelectTrigger aria-label="Status" className="rounded-full sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All clients</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="partial">Partly paid</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="no_deal">No deal set</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <ReadGate reads={paymentReads} label="the payments">
            {() => (
              <MoneyList
                label="Client payments" rows={filteredPaymentClients} rowKey={(c: any) => c.id} empty="No clients found" tableFrom={1280} minWidth={860}
                name={{
                  head: "Client",
                  cell: (c: any) => (
                    <>
                      <span className="block font-semibold">{c.full_name || "Unnamed"}</span>
                      <span className="block text-xs text-muted-foreground">{c.email}</span>
                    </>
                  ),
                }}
                columns={[
                  { head: "Coach", cell: (c: any) => c.coachName },
                  { head: "Deal amount", numeric: true, cell: (c: any) => (c.payment ? rupees(c.totalAmount) : "–") },
                  { head: "Paid", numeric: true, cell: (c: any) => (c.payment ? rupees(c.totalPaid) : "–") },
                  { head: "Pending", numeric: true, cell: (c: any) => (c.payment ? rupees(Math.max(c.pending, 0)) : "–") },
                  { head: "Status", cell: (c: any) => <MoneyChip status={c.payment ? c.status : "no_deal"} /> },
                ]}
                actions={paymentActions}
              />
            )}
          </ReadGate>
        </TabsContent>

        {/* ================================================================ */}
        {/* COMMISSIONS TAB */}
        {/* ================================================================ */}
        <TabsContent value="commissions" className="mt-6 space-y-4">
          <SearchBox value={commissionSearch} onChange={setCommissionSearch} label="Search coaches" className="sm:max-w-sm" />

          <ReadGate reads={allReads} label="the commissions">
            {() => (
              <>
                <MoneyList
                  label="Coach commissions" rows={filteredCoaches} rowKey={(c: any) => c.coachId} empty="No coaches found" tableFrom={1280} minWidth={860}
                  name={coachColumn}
                  columns={[
                    { head: "Commission", numeric: true, cell: commissionWords },
                    { head: "Clients", numeric: true, cell: (c: any) => c.totalClients },
                    { head: "Revenue", numeric: true, cell: (c: any) => rupees(c.totalRevenue) },
                    { head: "Collected", numeric: true, cell: (c: any) => rupees(c.totalCollected) },
                    { head: "Pending", numeric: true, cell: (c: any) => rupees(c.totalPending) },
                    { head: "Earned", numeric: true, cell: (c: any) => rupees(c.commissionEarned) },
                  ]}
                  actions={(coach: any) => (
                    <Button type="button" variant="secondary" size="icon" disabled={!canSetCommission} onClick={() => { returns.remember(); handleSetCommission(coach); }} title="Set commission %" aria-label={`Set commission % for ${coach.coachName}`}>
                      <Pencil aria-hidden />
                    </Button>
                  )}
                />
                {filteredCoaches.length > 0 && (
                  <section aria-label="Totals" className={CARD}>
                    <h2 className="text-sm text-muted-foreground">All deals, with or without a coach</h2>
                    <dl className="mt-3 grid grid-cols-2 gap-4 tabular-nums sm:grid-cols-4">
                      {[
                        ["Revenue", summary.totalRevenue], ["Collected", summary.totalCollected],
                        ["Commissions", summary.totalCommissions], ["Net revenue", summary.netRevenue],
                      ].map(([label, amount]) => (
                        <div key={label as string}>
                          <dt className="text-xs text-muted-foreground">{label}</dt>
                          <dd className="font-display text-lg font-medium">{rupees(amount as number)}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}
              </>
            )}
          </ReadGate>
        </TabsContent>
      </Tabs>
      {/* ================================================================ */}
      {/* DIALOGS */}
      {/* ================================================================ */}

      {/* Set Deal Amount Dialog */}
      <Dialog open={setAmountDialogOpen} onOpenChange={setSetAmountDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={returns.onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>
              {selectedClientForAmount?.payment ? "Edit Deal Amount" : "Set Deal Amount"}
            </DialogTitle>
            <DialogDescription>
              {selectedClientForAmount?.full_name || selectedClientForAmount?.email}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="deal-amount">Total Amount (INR)</Label>
              <Input
                type="number"
                id="deal-amount" placeholder="e.g. 30000"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="deal-notes">Notes (optional)</Label>
              <Input
                id="deal-notes" placeholder="e.g. 3-month package, referred by..."
                value={amountNotes}
                onChange={(e) => setAmountNotes(e.target.value)}
              />
            </div>
          </div>
          {setAmountDialogOpen && dealBusy && !(setAmountMutation.isPending && setAmountMutation.variables?.opening === amountOpening.current) && <StillSaving what="deal amount" />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setSetAmountDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const amount = parseFloat(amountInput);
                if (!amount || amount <= 0) {
                  toast({ title: "Enter a valid amount", variant: "destructive" });
                  return;
                }
                if (queryClient.isMutating({ mutationKey: WRITES.deal })) return;   // two presses before the button has changed
                setAmountMutation.mutate({
                  opening: amountOpening.current,
                  name: selectedClientForAmount.full_name || selectedClientForAmount.email,
                  clientId: selectedClientForAmount.id,
                  amount,
                  notes: amountNotes || undefined,
                });
              }}
              disabled={!setAmountDialogOpen || setAmountMutation.isPending || dealBusy || !canPay}
            >
              {setAmountMutation.isPending && setAmountMutation.variables?.opening === amountOpening.current ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Record Payment / Transaction Dialog */}
      <Dialog open={recordPaymentDialogOpen} onOpenChange={setRecordPaymentDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={returns.onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>Record Payment</DialogTitle>
            <DialogDescription>
              {selectedPaymentForTransaction?.clientName} &mdash; Deal:{" "}
              {selectedPaymentForTransaction
                // What is paid as the figures are now: the dialog covers the page, and after a lost answer this is what to check.
                ? `${rupeesExact(parseFloat(selectedPaymentForTransaction.total_amount))} · Paid so far: ${rupeesExact(transactionsByPayment.get(selectedPaymentForTransaction.id) || 0)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="payment-amount">Amount Received (INR)</Label>
              <Input
                type="number"
                id="payment-amount" placeholder="e.g. 15000"
                value={transactionAmount}
                onChange={(e) => setTransactionAmount(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payment-date">Payment Date</Label>
              <Input
                id="payment-date" type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="payment-method">Payment Method</Label>
              <Select value={transactionMethod} onValueChange={setTransactionMethod}>
                <SelectTrigger id="payment-method">
                  <SelectValue placeholder="Select method" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                  <SelectItem value="upi">UPI</SelectItem>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="payment-notes">Notes (optional)</Label>
              <Input
                id="payment-notes" placeholder="e.g. First installment"
                value={transactionNotes}
                onChange={(e) => setTransactionNotes(e.target.value)}
              />
            </div>
          </div>
          {recordPaymentDialogOpen && paymentBusy && !(recordTransactionMutation.isPending && recordTransactionMutation.variables?.opening === paymentOpening.current) && <StillSaving what="payment" />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecordPaymentDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const amount = parseFloat(transactionAmount);
                if (!amount || amount <= 0) {
                  toast({ title: "Enter a valid amount", variant: "destructive" });
                  return;
                }
                if (!transactionDate) {
                  toast({ title: "Select a date", variant: "destructive" });
                  return;
                }
                if (queryClient.isMutating({ mutationKey: WRITES.payment })) return;
                recordTransactionMutation.mutate({
                  opening: paymentOpening.current,
                  name: selectedPaymentForTransaction.clientName,
                  paymentId: selectedPaymentForTransaction.id,
                  amount,
                  date: transactionDate,
                  method: transactionMethod || undefined,
                  notes: transactionNotes || undefined,
                });
              }}
              disabled={!recordPaymentDialogOpen || recordTransactionMutation.isPending || paymentBusy || !canPay}
            >
              {recordTransactionMutation.isPending && recordTransactionMutation.variables?.opening === paymentOpening.current ? "Recording..." : "Record Payment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Set Commission Dialog */}
      <Dialog open={commissionDialogOpen} onOpenChange={setCommissionDialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto" onCloseAutoFocus={returns.onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>Set Commission Percentage</DialogTitle>
            <DialogDescription>
              {selectedCoachForCommission?.coachName}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="commission">Commission Percentage (%)</Label>
              <Input
                type="number"
                id="commission" placeholder="e.g. 15"
                min="0"
                max="100"
                step="0.5"
                value={commissionInput}
                onChange={(e) => setCommissionInput(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                This page counts this percentage of the money their clients have paid. Monthly payouts use it on each month's share of their clients' deals.
              </p>
            </div>
          </div>
          {commissionDialogOpen && commissionBusy && !(setCommissionMutation.isPending && setCommissionMutation.variables?.opening === commissionOpening.current) && <StillSaving what="commission" />}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCommissionDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                const pct = parseFloat(commissionInput);
                if (isNaN(pct) || pct < 0 || pct > 100) {
                  toast({ title: "Enter a valid percentage (0-100)", variant: "destructive" });
                  return;
                }
                if (queryClient.isMutating({ mutationKey: WRITES.commission })) return;
                setCommissionMutation.mutate({
                  opening: commissionOpening.current,
                  name: selectedCoachForCommission.coachName,
                  coachId: selectedCoachForCommission.coachId,
                  percentage: pct,
                });
              }}
              disabled={!commissionDialogOpen || setCommissionMutation.isPending || commissionBusy || !canSetCommission}
            >
              {setCommissionMutation.isPending && setCommissionMutation.variables?.opening === commissionOpening.current ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Transactions Dialog */}
      <Dialog open={viewTransactionsDialogOpen} onOpenChange={setViewTransactionsDialogOpen}>
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto" onCloseAutoFocus={returns.onCloseAutoFocus}>
          <DialogHeader>
            <DialogTitle>Payment History</DialogTitle>
            <DialogDescription>
              {viewed && (
                <>
                  {viewedClient} &middot; Deal: {rupeesExact(parseFloat(viewed.total_amount))} &mdash;{" "}
                  <MoneyChip status={viewed.payment_status} />
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            {loadingTransactions ? (
              <div role="status" aria-label="Loading the payment history" className="space-y-2">
                <Skeleton className="h-16 bg-secondary" />
                <Skeleton className="h-16 bg-secondary" />
              </div>
            ) : historyFailed ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
                <span className="text-danger">Couldn't load the payment history</span>
                <Button type="button" size="sm" variant="secondary" className="min-h-11 sm:min-h-9" aria-label="Retry payment history" onClick={() => handleViewTransactions(viewingPayment)}>Retry</Button>
              </div>
            ) : viewingTransactions.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No payments recorded yet</p>
            ) : (
              <div className="space-y-3 tabular-nums">
                <ul className="max-h-[300px] space-y-2 overflow-y-auto">
                  {viewingTransactions.map((t: any) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 rounded-lg bg-sunken p-3">
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <p className="text-sm font-semibold">{rupeesExact(parseFloat(t.amount))}</p>
                        <p className="text-xs text-muted-foreground">{dateWords(t.payment_date)} &middot; {methodWords(t.payment_method)}</p>
                        {t.notes && <p className="mt-1 text-xs text-muted-foreground">{t.notes}</p>}
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        size="icon"
                        className="shrink-0"
                        disabled={deleteTransactionMutation.isPending || deleteBusy || !canPay}
                        aria-label={`Delete ${rupeesExact(parseFloat(t.amount))} of ${dateWords(t.payment_date)}`}
                        onClick={(event) => { deleteAsker.current = event.currentTarget; toDelete.current = t; setDeleting(t); setAsking(true); }}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </li>
                  ))}
                </ul>
                <dl className="space-y-1 border-t border-border pt-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="font-medium">Total Paid</dt>
                    <dd className="font-semibold">{rupeesExact(viewedPaid)}</dd>
                  </div>
                  {viewed && (
                    <div className="flex justify-between gap-3">
                      <dt className="font-medium">{remaining < 0 ? "Paid over the deal" : "Remaining"}</dt>
                      <dd className="font-semibold">{rupeesExact(Math.abs(remaining))}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent onCloseAutoFocus={(event) => { event.preventDefault(); deleteAsker.current?.focus(); }}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {deleting && `Delete ${rupeesExact(parseFloat(deleting.amount))} from ${viewedClient}, ${dateWords(deleting.payment_date)}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>The payment status is then worked out again from what is left.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              disabled={!canPay || deleteBusy}
              onClick={() => {
                const t = toDelete.current;
                toDelete.current = null;
                if (!t || queryClient.isMutating({ mutationKey: WRITES.delete })) return;
                const person = clientMap.get(viewed?.client_id);
                deleteTransactionMutation.mutate({ name: person?.full_name || person?.email, amount: parseFloat(t.amount), transactionId: t.id, paymentId: t.client_payment_id });
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
