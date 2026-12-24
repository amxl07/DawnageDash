/** How money, its states and its dates read on the admin's Business and Payouts pages. Display only: nothing here is written. */
import { format, parseISO } from "date-fns";
import { wholeShares } from "./admin-overview";
import type { StatusTone } from "../components/dash/StatusChip";

const inr = (amount: number, digits: number) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: digits, maximumFractionDigits: digits,
}).format(amount || 0);   // never "-₹0"

const known = (amount: number | null | undefined): amount is number => typeof amount === "number" && Number.isFinite(amount);

/** A total or a worked-out amount, to the rupee. A missing one is "–", and 0 is "₹0". */
export const rupees = (amount: number | null | undefined): string => (known(amount) ? inr(Math.round(amount) || 0, 0) : "–");

/** One stored record, or a figure in a dialog: with its paise when it has some, so that a list adds up. */
export function rupeesExact(amount: number | null | undefined): string {
  if (!known(amount)) return "–";
  const paise = Math.round(amount * 100);
  return inr(paise / 100, paise % 100 ? 2 : 0);
}

const STATUSES: Record<string, { tone: StatusTone; label: string }> = {
  paid: { tone: "success", label: "Paid" },
  partial: { tone: "warning", label: "Partly paid" },
  pending: { tone: "neutral", label: "Pending" },
  // The data has no such status and no due date; only the word is ready.
  overdue: { tone: "danger", label: "Overdue" },
  no_deal: { tone: "neutral", label: "No deal set" },
};

export const moneyStatus = (status: string) => STATUSES[status] ?? { tone: "neutral" as const, label: status };

/** Every deal by its status, and every client with no deal. A deal whose account was deleted still counts as a deal. */
export function paymentParts(clients: { id: string }[], payments: { client_id: string | null; payment_status: string }[]) {
  const dealt = new Set(payments.map((p) => p.client_id));
  const statuses = ["paid", "partial", "pending", ...Array.from(new Set(payments.map((p) => p.payment_status))).filter((s) => !["paid", "partial", "pending"].includes(s))];
  const counts = [
    ...statuses.map((status) => ({ status, count: payments.filter((p) => p.payment_status === status).length })),
    { status: "no_deal", count: clients.filter((c) => !dealt.has(c.id)).length },
  ];
  const shares = wholeShares(counts.map((c) => c.count));
  return counts.map((c, i) => ({ status: c.status, name: moneyStatus(c.status).label, count: c.count, share: shares[i] }));
}

/** "17 Dec 2026" for a stored date, read as that day wherever the browser is. */
export function dateWords(value: string | null | undefined): string {
  if (!value) return "–";
  const day = parseISO(value);
  return Number.isNaN(day.getTime()) ? value : format(day, "d MMM yyyy");
}

/** Months are 1 to 12, as they are stored. */
export const periodWords = (month: number, year: number) => format(new Date(year, month - 1, 1), "MMMM yyyy");
/** A month's payout is due on the 4th of the next. */
export const dueWords = (month: number, year: number) => format(new Date(year, month, 4), "d MMM yyyy");

const METHODS: Record<string, string> = { bank_transfer: "Bank transfer", upi: "UPI", cash: "Cash", card: "Card", other: "Other" };

export function methodWords(method: string | null | undefined): string {
  if (!method) return "–";
  const words = method.replace(/_/g, " ");
  return METHODS[method] ?? words.charAt(0).toUpperCase() + words.slice(1);
}
