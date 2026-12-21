import { normalizeKnownItemKind } from '@/lib/visionaid';
import type { MobileNet } from '@tensorflow-models/mobilenet';

export interface KnownObjectPhoto {
  id: string;
  name: string;
  kind: string | null;
  imageUrl: string;
}

export interface KnownObjectDetection {
  bbox: [number, number, number, number];
  score: number;
}

let localModelPromise: Promise<MobileNet> | undefined;
const referenceEmbeddingCache = new Map<string, Promise<number[][]>>();

export function selectKnownObjectReferences(items: readonly KnownObjectPhoto[], limit = 12) {
  return items.filter(item => normalizeKnownItemKind(item.kind) === 'object' && !!item.imageUrl)
    .slice(0, Math.max(0, limit));
}

export function cosineSimilarity(left: ArrayLike<number>, right: ArrayLike<number>): number {
  if (!left.length || left.length !== right.length) return 0;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (!leftNorm || !rightNorm) return 0;
  return dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm));
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('A saved object photo could not be loaded. Its saved image link may have expired or storage access may be blocked. Refresh saved objects and try again.'));
    image.src = source;
  });
}

async function getLocalFeatureModel() {
  localModelPromise ??= (async () => {
    const mobilenet = await import('@tensorflow-models/mobilenet');
    return mobilenet.load({ version: 2, alpha: 1.0 });
  })().catch(error => {
    localModelPromise = undefined;
    throw error;
  });
  return localModelPromise;
}

async function imageEmbedding(model: MobileNet, image: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) {
  const tensor = model.infer(image, true);
  try {
    return Array.from(await tensor.data());
  } finally {
    tensor.dispose();
  }
}

function cropVideoDetection(video: HTMLVideoElement, bbox: KnownObjectDetection['bbox']): HTMLCanvasElement | null {
  const [rawX, rawY, rawWidth, rawHeight] = bbox;
  const padding = Math.max(rawWidth, rawHeight) * 0.18;
  const x = Math.max(0, rawX - padding);
  const y = Math.max(0, rawY - padding);
  const right = Math.min(video.videoWidth, rawX + rawWidth + padding);
  const bottom = Math.min(video.videoHeight, rawY + rawHeight + padding);
  const width = right - x;
  const height = bottom - y;
  if (width < 24 || height < 24) return null;
  const canvas = document.createElement('canvas');
  canvas.width = 224;
  canvas.height = 224;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / width, canvas.height / height);
  const drawWidth = width * scale;
  const drawHeight = height * scale;
  context.drawImage(video, x, y, width, height,
    (canvas.width - drawWidth) / 2, (canvas.height - drawHeight) / 2, drawWidth, drawHeight);
  return canvas;
}

function centerCrop(image: HTMLImageElement): HTMLCanvasElement | null {
  const side = Math.min(image.naturalWidth, image.naturalHeight) * 0.82;
  if (side < 24) return null;
  const x = (image.naturalWidth - side) / 2;
  const y = (image.naturalHeight - side) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = 224;
  canvas.height = 224;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.drawImage(image, x, y, side, side, 0, 0, 224, 224);
  return canvas;
}

function referenceEmbeddings(model: MobileNet, item: KnownObjectPhoto): Promise<number[][]> {
  const key = `${item.id}:${item.imageUrl}`;
  const cached = referenceEmbeddingCache.get(key);
  if (cached) return cached;
  const pending = (async () => {
    const image = await loadImage(item.imageUrl);
    const embeddings = [await imageEmbedding(model, image)];
    const cropped = centerCrop(image);
    if (cropped) embeddings.push(await imageEmbedding(model, cropped));
    return embeddings;
  })();
  referenceEmbeddingCache.set(key, pending);
  while (referenceEmbeddingCache.size > 24) {
    const oldest = referenceEmbeddingCache.keys().next().value;
    if (!oldest) break;
    referenceEmbeddingCache.delete(oldest);
  }
  void pending.catch(() => {
    if (referenceEmbeddingCache.get(key) === pending) referenceEmbeddingCache.delete(key);
  });
  return pending;
}

/**
 * Compare saved references with both the full live frame and crops of objects
 * detected in that frame. Reference features are cached between live checks.
 * No image is uploaded and no hosted AI credits are consumed. This remains a
 * visual-similarity hint, not guaranteed physical-item identification.
 */
export async function compareKnownObjectsLocally(
  liveFrame: HTMLVideoElement,
  references: readonly KnownObjectPhoto[],
  threshold = 0.78,
  detections: readonly KnownObjectDetection[] = [],
): Promise<{ name: string; similarity: number } | null> {
  const selected = selectKnownObjectReferences(references);
  if (!selected.length) throw new Error('There are no saved object photos to compare.');
  if (liveFrame.readyState < 2 || !liveFrame.videoWidth || !liveFrame.videoHeight) {
    throw new Error('Wait until the live camera image is ready, then try again.');
  }

  const model = await getLocalFeatureModel();
  const liveCandidates: Array<HTMLVideoElement | HTMLCanvasElement> = [liveFrame];
  const topDetections = [...detections]
    .filter(item => Number.isFinite(item.score) && item.score >= 0.4)
    .sort((left, right) => right.score - left.score)
    .slice(0, 3);
  for (const detection of topDetections) {
    const crop = cropVideoDetection(liveFrame, detection.bbox);
    if (crop) liveCandidates.push(crop);
  }
  // Run model inference sequentially to avoid allocating many TensorFlow tensors
  // at once on lower-memory Android devices.
  const liveEmbeddings: number[][] = [];
  for (const candidate of liveCandidates) {
    liveEmbeddings.push(await imageEmbedding(model, candidate));
  }
  const referenceFeatures: number[][][] = [];
  for (const item of selected) {
    referenceFeatures.push(await referenceEmbeddings(model, item));
  }

  let best: { name: string; similarity: number } | null = null;
  for (let index = 0; index < selected.length; index += 1) {
    const features = referenceFeatures[index] ?? [];
    let itemSimilarity = 0;
    for (const liveEmbedding of liveEmbeddings) {
      for (const referenceEmbedding of features) {
        itemSimilarity = Math.max(itemSimilarity, cosineSimilarity(liveEmbedding, referenceEmbedding));
      }
    }
    if (!best || itemSimilarity > best.similarity) {
      best = { name: selected[index]!.name, similarity: itemSimilarity };
    }
  }
  return best && best.similarity >= threshold ? best : null;
}
