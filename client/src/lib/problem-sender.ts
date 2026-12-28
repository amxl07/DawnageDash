import type { Problem } from "@/lib/problems";
import { supabase } from "@/lib/supabase";

/** Tells the database about a problem (migration 23). False when it has no place for them yet; any other failure is only this report's. */
export async function sendProblem({ kind, page, path, message, detail, version }: Problem): Promise<boolean> {
  const { error } = await supabase.rpc("report_problem", { p_kind: kind, p_page: page, p_path: path, p_message: message, p_detail: detail, p_version: version });
  return error?.code !== "PGRST202";
}
