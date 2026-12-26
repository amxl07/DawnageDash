// Writes the SQL and, next to it, the one that puts the old text back.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

/** `<name>.sql` and `<name>.rollback.sql`. Never writes over a rollback of something else: that one may still be needed. */
export function saveSql(sqlPath: string, sql: string, rollback: string): [string, string] {
  const rollbackPath = `${sqlPath.replace(/\.sql$/, '')}.rollback.sql`;
  if (existsSync(rollbackPath) && readFileSync(rollbackPath, 'utf8') !== rollback) throw new Error(`${rollbackPath} puts back other templates, and may still be needed. No SQL was written. Give this SQL another name.`);
  writeFileSync(sqlPath, sql);
  writeFileSync(rollbackPath, rollback);
  return [sqlPath, rollbackPath];
}
