import { format, isSameYear } from "date-fns";

/** "12 Dec", with the year only when it isn't this one. */
export const shortDate = (iso: string) => format(new Date(iso), isSameYear(new Date(iso), new Date()) ? "d MMM" : "d MMM yyyy");
