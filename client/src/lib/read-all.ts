/** The API answers a read with at most 1000 rows, so a list is read in pages. Relative imports only, so tsx can test it. */
import { withinTime } from './time-limit';

export const PAGE = 1000;

type Row = Record<string, unknown>;
type Query = PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** Every row of a read. `page` asks for the rows `from` to `to`, in an order that is unique, so that pages neither overlap nor skip. */
export async function readAll(page: (from: number, to: number) => Query): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await withinTime(20_000, () => page(from, from + PAGE - 1));
    if (error) throw new Error(error.message);
    const part = (data ?? []) as Row[];
    rows.push(...part);
    if (part.length < PAGE) return rows;
  }
}
