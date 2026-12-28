import { supabase } from './supabase';

const PAGE = 1000;

/** Every row of a table that belongs to `userId`, a page at a time, so the API's row limit never cuts it short. */
export async function readAllRows<Row>(table: string, userId: string, { owner = 'user_id', order = 'id' }: { owner?: string; order?: string } = {}): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from(table).select('*').eq(owner, userId).order(order).range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as Row[]));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}
