// Deletes the meal photos that are due: those of meals of more than 60 days ago, and files that no meal names
// (meal_photos_to_remove in sqlmigrationfiles/2026-12-28_24_meal_logs.sql). The meals, their foods and numbers stay.
// Called every night by pg_cron (docs/review/2026-12-28-migration-24-meal-logs-runbook.md, step 6).
// Deployed with verify_jwt = false. It needs no sign-in: whoever calls it, it does only what is due, and it answers
// without a name or a number. Errors aren't logged as they are, because they can name a client's file.
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const BUCKET = 'meal_photos';
const failed = (step: string) => {
  console.error(`clean-meal-photos: could not ${step}`);
  return json(500, { ok: false });
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { ok: false });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc('meal_photos_to_remove', { p_limit: 500 });
  if (error) return failed('ask what is due');
  const due = ((data ?? []) as { name: string }[]).map((file) => file.name);

  for (let i = 0; i < due.length; i += 100) {
    const names = due.slice(i, i + 100);
    const { error: removeError } = await admin.storage.from(BUCKET).remove(names);
    if (removeError) return failed('delete the files');
    // In the request's address, so fewer at once.
    for (let from = 0; from < names.length; from += 50) {
      const { error: noteError } = await admin.from('meal_logs').update({ photo_removed_at: new Date().toISOString() }).in('photo', names.slice(from, from + 50));
      if (noteError) return failed('note it on the meals');
    }
  }
  return json(200, { ok: true });
});
