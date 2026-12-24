/** How money, its states and its dates read on the admin's Business and Payouts pages, and the small rules of what they save. */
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

/** The day it is where the admin is, as a date field and the database take it. Not the UTC day: that is yesterday until 05:30 in India. */
export const localDay = (now: Date = new Date()): string => format(now, "yyyy-MM-dd");

/** Whether a month (1 to 12) of a year is after the one it is now: nothing can be paid out for it. */
export const monthNotBegun = (month: number, year: number, now: Date = new Date()): boolean =>
  year > now.getFullYear() || (year === now.getFullYear() && month > now.getMonth() + 1);

/** The month to show when a year is chosen: the one that was chosen, or the current one when that hasn't come in this year. */
export const clampMonth = (month: number, year: number, now: Date = new Date()): number =>
  (monthNotBegun(month, year, now) ? now.getMonth() + 1 : month);

/** A client's status from what has been paid towards the deal, compared in whole paise. */
export function paymentStatusFor(amounts: (number | string)[], total: number | string): "paid" | "partial" | "pending" {
  const paise = (amount: number | string) => Math.round(Number(amount) * 100);
  const paid = amounts.reduce<number>((sum, amount) => sum + paise(amount), 0);
  if (paid >= paise(total)) return "paid";
  return paid > 0 ? "partial" : "pending";
}

/** A typed payout amount, to the paisa. Null when it is less than 0 or not a number: nothing is put in its place. */
export function payoutAmount(typed: string): number | null {
  const amount = typed.trim() ? Number(typed) : NaN;
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : null;
}

export type Written = "payment" | "payout" | "deal amount" | "commission" | "delete";

/**
 * Whether a failed write got no answer from the database, which refuses with a code: the write may have arrived.
 * (A browser's own error can carry a short number as its code: that is no answer either.)
 */
export const noAnswer = (error: { code?: string | number }): boolean => !/^[0-9A-Z]{5}$|^PGRST/.test(String(error.code ?? ""));

/**
 * What to say when a write failed. Messages can come over another dialog, so they say who they are about: `name` as the page shows
 * it, `period` for a payout, `open` when the dialog that sent it is still on the screen.
 */
export function writeFailure(
  error: { message?: string; code?: string | number },
  what: Written,
  { name, period, open }: { name?: string; period?: string; open?: boolean },
) {
  const someone = what === "payout" || what === "commission" ? "This coach" : "This client";
  const whose = `${name || someone}'s`;
  const lost: Record<Written, string> = {
    payment: `${whose} payment may have been saved. Check their figures before you record it again.`,
    "deal amount": `${whose} deal amount may have been saved. Check it before you set it again.`,
    delete: `${whose} payment may have been deleted. Check their payments before you delete it again.`,
    payout: `${whose} payout for ${period} may have been saved. Check it before you record it again.`,
    commission: `${whose} commission may have been saved. Check it before you set it again.`,
  };
  const unanswered = noAnswer(error);
  return {
    title: unanswered ? "No answer from the server" : "Error",
    description: unanswered ? lost[what] : open ? error.message : `${name || someone}: ${error.message}`,
    variant: "destructive" as const,
  };
}

/** Said, without alarm, when a write is in and the client's status couldn't be worked out after it. */
export const STATUS_NOT_UPDATED = "Its status couldn't be updated. It will be worked out again with the next payment.";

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
