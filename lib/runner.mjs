import { writeFileSync, renameSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { rankByHistogram } from '/opt/filelab/lib/histogram.mjs';

const payload = JSON.parse(process.argv[2]);
const { jobId, files, outDir } = payload;

const result = await rankByHistogram(files);

const tmp = join(outDir, `.ranking.${process.pid}.tmp`);
const finalPath = join(outDir, 'ranking.json');
writeFileSync(tmp, JSON.stringify(result, null, 2));

const fd = openSync(tmp, 'r+');
fsyncSync(fd);
closeSync(fd);
renameSync(tmp, finalPath);

if (process.send) {
  process.send({ event: 'done', jobId, summary: result });
}
