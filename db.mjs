import { execFileSync } from 'node:child_process';
export const database = process.env.GOLD_FX_DB || '/var/lib/gold-fx/history.db';
export function sql(statement, readonly = false) {
  const args = ['-batch', '-json', '-cmd', '.timeout 10000'];
  if (readonly) args.push('-readonly');
  return execFileSync('sqlite3', [...args, database, statement],
    { encoding: 'utf8', timeout: 15000 }).trim();
}
export function query(statement) {
  return JSON.parse(sql(statement, true) || '[]');
}
