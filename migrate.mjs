import { readdirSync, readFileSync } from 'node:fs';

const migrationsDir = new URL('./migrations/', import.meta.url);

// Applies schema.sql, then every migrations/*.sql file not yet recorded in schema_migrations.
// Each migration runs in its own IMMEDIATE transaction and is re-checked under the lock, so two
// processes starting at once cannot apply the same migration twice. Migration files must not
// contain BEGIN/COMMIT themselves.
export function migrate(db) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_ms INTEGER NOT NULL)');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const files = readdirSync(migrationsDir).filter(name => name.endsWith('.sql')).sort();
  for (const name of files) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const applied = db.prepare('SELECT 1 FROM schema_migrations WHERE name = ?').get(name);
      if (!applied) {
        db.exec(readFileSync(new URL(name, migrationsDir), 'utf8'));
        db.prepare('INSERT INTO schema_migrations (name, applied_ms) VALUES (?, ?)').run(name, Date.now());
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}
