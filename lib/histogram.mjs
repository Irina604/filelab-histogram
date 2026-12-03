import sharp from 'sharp';

export const BINS = 16;

// Декодировать PNG в сырой RGB без ресайза.
export async function decodeRGB(path) {
  const { data, info } = await sharp(path, { failOn: 'error' })
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new Error('expected RGB');
  return { data, width: info.width, height: info.height };
}

// 16 корзин на канал, нормировка на число пикселей.
export function histogramsRGB({ data, width, height }) {
  const N = width * height;
  const H = {
    R: new Float64Array(BINS),
    G: new Float64Array(BINS),
    B: new Float64Array(BINS),
  };
  for (let i = 0; i < data.length; i += 3) {
    H.R[Math.floor(data[i]     / 16)] += 1;
    H.G[Math.floor(data[i + 1] / 16)] += 1;
    H.B[Math.floor(data[i + 2] / 16)] += 1;
  }
  for (let b = 0; b < BINS; b++) {
    H.R[b] /= N; H.G[b] /= N; H.B[b] /= N;
  }
  return H;
}

// Сумма трёх L1-расстояний.
export function l1Distance(h1, h2) {
  let d = 0;
  for (const c of ['R', 'G', 'B']) {
    for (let b = 0; b < BINS; b++) d += Math.abs(h1[c][b] - h2[c][b]);
  }
  return d;
}

// files: [{ name, path }], files[0] — запрос.
export async function rankByHistogram(files) {
  if (!Array.isArray(files) || files.length < 2) {
    throw Object.assign(new Error('need query + at least one candidate'), { code: 'bad_input' });
  }
  const query = histogramsRGB(await decodeRGB(files[0].path));
  const candidates = [];
  for (let i = 1; i < files.length; i++) {
    const h = histogramsRGB(await decodeRGB(files[i].path));
    candidates.push({
      index: i,
      name: files[i].name,
      distance: l1Distance(query, h),
    });
  }
  candidates.sort((a, b) => a.distance - b.distance || a.index - b.index);
  return {
    method: 'sum of L1 distances over R,G,B 16-bin normalized histograms',
    bins: BINS,
    query: files[0].name,
    ranking: candidates.map((c, rank) => ({
      rank: rank + 1,
      index: c.index,
      name: c.name,
      distance: c.distance,
    })),
  };
}
