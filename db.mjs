import { DatabaseSync } from 'node:sqlite';
import { migrate } from './migrate.mjs';

export const database = process.env.GOLD_FX_DB || '/var/lib/gold-fx/history.db';
const handle = new DatabaseSync(database);
handle.exec('PRAGMA busy_timeout = 10000');
migrate(handle);

const statements = new Map();
function prepare(sql) {
  let statement = statements.get(sql);
  if (!statement) {
    statement = handle.prepare(sql);
    statements.set(sql, statement);
  }
  return statement;
}

// Values are always bound as parameters; never interpolate external data into SQL.
export function query(sql, params = []) {
  return prepare(sql).all(...params);
}

export function run(sql, params = []) {
  return prepare(sql).run(...params);
}

export function transaction(work) {
  handle.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    handle.exec('COMMIT');
    return result;
  } catch (error) {
    handle.exec('ROLLBACK');
    throw error;
  }
}

export function close() {
  statements.clear();
  handle.close();
}
