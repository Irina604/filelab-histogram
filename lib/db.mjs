import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const DB_PATH = process.env.DB_PATH || '/home/irina/filelab-hist/data/filelab.sqlite';
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL,
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  params TEXT NOT NULL DEFAULT '{}',
  error_code TEXT,
  error_message TEXT,
  summary TEXT
);
CREATE TABLE IF NOT EXISTS files (
  job_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  role TEXT NOT NULL,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  internal_path TEXT NOT NULL,
  PRIMARY KEY (job_id, idx)
);
CREATE TABLE IF NOT EXISTS results (
  job_id TEXT NOT NULL,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  path TEXT NOT NULL,
  PRIMARY KEY (job_id, name)
);
`);

const nowISO = () => new Date().toISOString();

export function createJob(id, params, filesMeta) {
  const tx = db.prepare('BEGIN'); const commit = db.prepare('COMMIT'); const rollback = db.prepare('ROLLBACK');
  tx.run();
  try {
    db.prepare(`INSERT INTO jobs (id, state, created_at, params) VALUES (?, 'queued', ?, ?)`)
      .run(id, nowISO(), JSON.stringify(params || {}));
    const ins = db.prepare(`INSERT INTO files (job_id, idx, role, name, size, internal_path) VALUES (?,?,?,?,?,?)`);
    for (const f of filesMeta) ins.run(id, f.idx, f.role, f.name, f.size, f.internal_path);
    commit.run();
  } catch (e) { rollback.run(); throw e; }
}

export function getJob(id) {
  const job = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  if (!job) return null;
  const results = db.prepare('SELECT name, size FROM results WHERE job_id = ? ORDER BY name').all(id);
  return { ...job, results };
}

export function listJobs(limit = 100) {
  return db.prepare('SELECT * FROM jobs ORDER BY created_at DESC, id DESC LIMIT ?').all(limit);
}
