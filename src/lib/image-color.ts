import { colorDistance } from "./color";

export interface DominantColor {
  hex: string;
  /** 0–100 share of sampled pixels in this bucket. */
  coverage: number;
}

function channel(value: number): string {
  return Math.round(Math.min(255, Math.max(0, value)))
    .toString(16)
    .padStart(2, "0");
}

export function rgbaToHex(r: number, g: number, b: number, a = 255): string {
  const base = `#${channel(r)}${channel(g)}${channel(b)}`;
  return a >= 255 ? base : `${base}${channel(a)}`;
}

/**
 * Average the (2r+1)x(2r+1) neighborhood around a pixel. A 3x3 average
 * (r=1) reads as "the pixel" in a photo without single-pixel compression
 * noise; larger radii muddy easily, so callers should stay small.
 */
export function sampleAt(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  radius = 1,
): string | null {
  if (!data.length || width <= 0 || height <= 0) return null;

  const cx = Math.round(Math.min(width - 1, Math.max(0, x)));
  const cy = Math.round(Math.min(height - 1, Math.max(0, y)));

  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  let n = 0;

  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const px = cx + dx;
      const py = cy + dy;
      if (px < 0 || py < 0 || px >= width || py >= height) continue;
      const i = (py * width + px) * 4;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      a += data[i + 3];
      n++;
    }
  }

  if (!n) return null;
  return rgbaToHex(r / n, g / n, b / n, a / n);
}

interface Bucket {
  r: number;
  g: number;
  b: number;
  a: number;
  count: number;
}

/**
 * Dominant colors by quantized bucketing (5 bits/channel) over a strided
 * sample of the image. Coverage is the bucket's share of sampled pixels,
 * so the strip reads like the image feels (a 90% field vs a 2% accent).
 * Near-duplicate buckets (CIEDE2000 < 8) merge into the larger one.
 */
export function extractDominantColors(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  count = 6,
): DominantColor[] {
  if (!data.length || width <= 0 || height <= 0 || count <= 0) return [];

  const totalPixels = width * height;
  const stride = Math.max(1, Math.floor(totalPixels / 10000));

  const buckets = new Map<string, Bucket>();
  let sampled = 0;

  for (let p = 0; p < totalPixels; p += stride) {
    const i = p * 4;
    const alpha = data[i + 3];
    if (alpha < 128) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const key = `${r >> 3},${g >> 3},${b >> 3},${alpha >> 7}`;

    const bucket = buckets.get(key);
    if (bucket) {
      bucket.r += r;
      bucket.g += g;
      bucket.b += b;
      bucket.a += alpha;
      bucket.count++;
    } else {
      buckets.set(key, { r, g, b, a: alpha, count: 1 });
    }
    sampled++;
  }

  if (!sampled) return [];

  const ranked = [...buckets.values()]
    .map((bucket) => ({
      hex: rgbaToHex(
        bucket.r / bucket.count,
        bucket.g / bucket.count,
        bucket.b / bucket.count,
        bucket.a / bucket.count,
      ),
      coverage: (bucket.count / sampled) * 100,
    }))
    .sort((x, y) => y.coverage - x.coverage);

  const picked: DominantColor[] = [];
  for (const candidate of ranked) {
    if (picked.length >= count) break;
    const nearDuplicate = picked.some((existing) => {
      const distance = colorDistance(existing.hex, candidate.hex);
      return distance !== null && distance < 8;
    });
    if (!nearDuplicate) picked.push(candidate);
  }

  return picked;
}
