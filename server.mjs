import sharp from 'sharp';
import express from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createJob, getJob, listJobs } from '/opt/filelab/lib/db.mjs';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || '/var/lib/filelab';
const VERSION = existsSync('/opt/filelab/VERSION') ? readFileSync('/opt/filelab/VERSION', 'utf8').trim() : 'dev-08';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 10, fileSize: 10 * 1024 * 1024 },
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: VERSION, topic: '08' });
});

app.post('/api/jobs', upload.array('files', 10), async (req, res) => {
  try {
    const files = req.files || [];
    if (files.length < 2) return res.status(400).json({ message: 'Нужно минимум 2 файла' });
    if (files.length > 10) return res.status(413).json({ message: 'Слишком много файлов' });

    const totalSize = files.reduce((s, f) => s + f.size, 0);
    if (totalSize > 50 * 1024 * 1024) return res.status(413).json({ message: 'Суммарный размер превышает 50 МБ' });
    
       
    let params = {};
    if (req.body.params) {
      try {
        params = JSON.parse(req.body.params);
      } catch (e) {
        return res.status(400).json({ message: 'params is not valid JSON' });
      }
    }
    const allowedKeys = []; // В теме 08 допустимых параметров нет
    for (const key of Object.keys(params)) {
      if (!allowedKeys.includes(key)) {
        return res.status(400).json({ message: `Неизвестный параметр: ${key}` });
      }
    }
  
    const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const f of files) {
      if (f.size < 8 || !f.buffer.subarray(0, 8).equals(PNG_SIG)) {
        return res.status(400).json({ message: `Файл ${f.originalname} не является PNG` });
      }
    }
        
    for (const f of files) {
      try {
        const metadata = await sharp(f.buffer).metadata();
        const pixels = metadata.width * metadata.height;
        if (pixels > 4_000_000) {
          return res.status(400).json({ message: `Файл ${f.originalname} превышает лимит 4 млн пикселей` });
        }
      } catch (e) {
        return res.status(400).json({ message: `Не удалось прочитать изображение ${f.originalname}` });
      }
    }
    

    const jobId = randomUUID();
    const jobDir = join(DATA_DIR, 'jobs', jobId);
    const inDir = join(jobDir, 'in');
    const outDir = join(jobDir, 'out');
    mkdirSync(inDir, { recursive: true });
    mkdirSync(outDir, { recursive: true });

    const filesMeta = files.map((f, i) => {
      const safeName = `file_${i}.png`;
      const filePath = join(inDir, safeName);
      writeFileSync(filePath, f.buffer);
      return { idx: i, role: i === 0 ? 'query' : 'candidate', name: f.originalname, size: f.size, internal_path: filePath };
    });

    createJob(jobId, params, filesMeta);
    res.status(202).json({ id: jobId, state: 'queued' });
  } catch (e) {
    console.error(e);
    res.status(500).json({ message: 'Внутренняя ошибка сервера' });
  }
});

app.get('/api/jobs', (req, res) => {
  const jobs = listJobs(100).map(j => ({
    id: j.id, state: j.state, createdAt: j.created_at, startedAt: j.started_at, finishedAt: j.finished_at,
  }));
  res.json({ jobs });
});

app.get('/api/jobs/:id', (req, res) => {
  const j = getJob(req.params.id);
  if (!j) return res.status(404).json({ message: 'Задание не найдено' });
  res.json({
    id: j.id, state: j.state,
    createdAt: j.created_at, startedAt: j.started_at, finishedAt: j.finished_at,
    error: j.error_code ? { code: j.error_code, message: j.error_message } : null,
    results: j.results.map(r => ({ name: r.name, size: r.size, url: `/api/jobs/${j.id}/results/${encodeURIComponent(r.name)}` })),
    summary: j.summary ? JSON.parse(j.summary) : null,
  });
});

app.get('/api/jobs/:id/results/:name', (req, res) => {
  const j = getJob(req.params.id);
  if (!j) return res.status(404).json({ message: 'Задание не найдено' });
  const r = j.results.find(x => x.name === req.params.name);
  if (!r) return res.status(404).json({ message: 'Файл не найден' });
  const path = join(DATA_DIR, 'jobs', j.id, 'out', r.name);
  if (!existsSync(path)) return res.status(404).json({ message: 'Файл отсутствует' });
  res.setHeader('Content-Disposition', `attachment; filename="${basename(r.name)}"`);
  res.sendFile(path);
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(JSON.stringify({ event: 'api_started', port: PORT, version: VERSION }));
});
