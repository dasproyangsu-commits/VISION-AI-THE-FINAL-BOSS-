export function objectPosition(x: number, width: number, frameWidth: number) {
  const center = (x + width / 2) / frameWidth;
  return center < 1 / 3 ? 'left' : center > 2 / 3 ? 'right' : 'center';
}

export interface ShortDetection {
  label: string;
  position: 'left' | 'center' | 'right';
  count: number;
  score: number;
}

export function formatShortDetections(
  detections: ReadonlyArray<{ class: string; bbox: [number, number, number, number]; score: number }>,
  frameWidth: number,
  maxItems = 4,
): { items: ShortDetection[]; spoken: string } {
  const safeWidth = Math.max(1, frameWidth);
  const grouped = new Map<string, ShortDetection>();
  const sorted = [...detections].sort((a, b) => b.score - a.score);
  for (const item of sorted) {
    const position = objectPosition(item.bbox[0], item.bbox[2], safeWidth);
    const key = `${item.class}:${position}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
    } else if (grouped.size < maxItems) {
      grouped.set(key, { label: item.class, position, count: 1, score: item.score });
    }
  }
  const items = Array.from(grouped.values());
  const spoken = items
    .map(item => `${item.count > 1 ? `${item.count} ${item.label}s` : item.label} ${item.position}`)
    .join(', ');
  return { items, spoken };
}

export function frameMotionScore(prev: Uint8ClampedArray, next: Uint8ClampedArray): number {
  const len = Math.min(prev.length, next.length);
  if (len < 4) return 0;
  let diff = 0;
  let pixels = 0;
  for (let i = 0; i < len; i += 4) {
    const prevLum = ((prev[i] ?? 0) * 3 + (prev[i + 1] ?? 0) * 6 + (prev[i + 2] ?? 0)) / 10;
    const nextLum = ((next[i] ?? 0) * 3 + (next[i + 1] ?? 0) * 6 + (next[i + 2] ?? 0)) / 10;
    diff += Math.abs(prevLum - nextLum);
    pixels += 1;
  }
  return pixels ? diff / pixels : 0;
}

export function hasVisualMotion(prev: Uint8ClampedArray, next: Uint8ClampedArray, threshold = 8): boolean {
  return frameMotionScore(prev, next) >= threshold;
}

export function estimateFrameSharpness(rgba: Uint8ClampedArray, width: number, height: number): number {
  if (width < 3 || height < 3 || rgba.length < width * height * 4) return 0;
  const lum = new Float32Array(width * height);
  for (let i = 0, p = 0; p < lum.length; i += 4, p += 1) {
    lum[p] = ((rgba[i] ?? 0) * 3 + (rgba[i + 1] ?? 0) * 6 + (rgba[i + 2] ?? 0)) / 10;
  }
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const idx = y * width + x;
      const lap =
        4 * (lum[idx] ?? 0) -
        (lum[idx - 1] ?? 0) -
        (lum[idx + 1] ?? 0) -
        (lum[idx - width] ?? 0) -
        (lum[idx + width] ?? 0);
      sum += lap;
      sumSq += lap * lap;
      count += 1;
    }
  }
  if (!count) return 0;
  const mean = sum / count;
  return Math.max(0, sumSq / count - mean * mean);
}

export function isFrameInFocus(rgba: Uint8ClampedArray, width: number, height: number, threshold = 25): boolean {
  return estimateFrameSharpness(rgba, width, height) >= threshold;
}

export function hasDeviceMotion(
  accel: { x?: number | null; y?: number | null; z?: number | null } | null | undefined,
  threshold = 1.2,
): boolean {
  if (!accel) return false;
  const x = accel.x ?? 0;
  const y = accel.y ?? 0;
  const z = accel.z ?? 0;
  return Math.hypot(x, y, z) >= threshold;
}

export function captureFrame(video: HTMLVideoElement) {
  if (!video.videoWidth || video.readyState < 2) throw new Error('Wait for the camera to be ready.');
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1600 / Math.max(video.videoWidth, video.videoHeight));
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot capture a camera image.');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.88);
}

export async function imageFromFile(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a JPG, PNG, or WebP photo smaller than 5 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot open the photo.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally { bitmap.close(); }
}