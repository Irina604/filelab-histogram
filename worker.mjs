import { fork } from 'node:child_process';
import { join } from 'node:path';
import { statSync } from 'node:fs';
import { db } from '/opt/filelab/lib/db.mjs';

const DATA_DIR = process.env.DATA_DIR || '/var/lib/filelab';
const nowISO = () => new Date().toISOString();

// При старте: прежние running -> failed/interrupted
{
  const rows = db.prepare(`SELECT id FROM jobs WHERE state='running'`).all();
  const upd = db.prepare(`UPDATE jobs SET state='failed', error_code='interrupted', error_message='worker restarted', finished_at=? WHERE id=?`);
  for (const r of rows) upd.run(nowISO(), r.id);
  if (rows.length) console.log(JSON.stringify({ event: 'recovered_interrupted', count: rows.length }));
}

function pickJob() {
  return db.prepare(`
    UPDATE jobs SET state='running', started_at=?
    WHERE id = (SELECT id FROM jobs WHERE state='queued' ORDER BY created_at, id LIMIT 1)
      AND state='queued'
    RETURNING id
  `).get(nowISO());
}

async function processJob(jobId) {
  const delay = Number(process.env.TEST_DELAY_MS || 0);
if (delay > 0) {
  console.log(JSON.stringify({ event: 'test-delay', jobId, ms: delay }));
  await new Promise(r => setTimeout(r, delay));
}
  const files = db.prepare(`SELECT idx, role, name, internal_path FROM files WHERE job_id=? ORDER BY idx`).all(jobId);
  const outDir = join(DATA_DIR, 'jobs', jobId, 'out');
  const payload = { jobId, outDir, files: files.map(f => ({ name: f.name, path: f.internal_path })) };

  const child = fork(join(process.cwd(), 'lib/runner.mjs'), [JSON.stringify(payload)], {
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });

  console.log(JSON.stringify({ event: 'job_started', jobId, pid: child.pid }));

  return new Promise((resolve) => {
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      child.kill('SIGKILL');
      db.prepare(`UPDATE jobs SET state='failed', error_code='timeout', error_message='timeout 120s', finished_at=? WHERE id=?`).run(nowISO(), jobId);
      console.log(JSON.stringify({ event: 'job_timeout', jobId }));
      resolve();
    }, 120_000);

    child.on('message', (msg) => {
      if (msg.event === 'done' && !finished) {
        finished = true;
        clearTimeout(timer);
        const resPath = join(outDir, 'ranking.json');
        const sz = statSync(resPath).size;
        db.prepare(`INSERT OR REPLACE INTO results (job_id, name, size, path) VALUES (?,?,?,?)`).run(jobId, 'ranking.json', sz, resPath);
        db.prepare(`UPDATE jobs SET state='succeeded', finished_at=?, summary=? WHERE id=?`).run(nowISO(), JSON.stringify(msg.summary), jobId);
        console.log(JSON.stringify({ event: 'job_succeeded', jobId }));
        resolve();
      }
    });

    child.on('exit', (code) => {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        db.prepare(`UPDATE jobs SET state='failed', error_code='crash', error_message=?, finished_at=? WHERE id=?`).run(`exit code ${code}`, nowISO(), jobId);
        console.log(JSON.stringify({ event: 'job_crashed', jobId, code }));
        resolve();
      }
    });
  });
}

const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY || 1);
let activeJobs = 0;

async function loop() {
  while (true) {
    if (activeJobs >= CONCURRENCY) {
      await new Promise(r => setTimeout(r, 100)); // ждём освобождения слота
      continue;
    }
    const job = pickJob();
    if (job) {
      activeJobs++;
      // Запускаем обработку БЕЗ await, чтобы не блокировать цикл
      processJob(job.id)
        .catch(console.error)
        .finally(() => { activeJobs--; });
    } else {
      await new Promise(r => setTimeout(r, 1000));
    }
  }
}
loop().catch(console.error);



