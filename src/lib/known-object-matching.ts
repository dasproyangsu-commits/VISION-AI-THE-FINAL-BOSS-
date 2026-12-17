import { normalizeKnownItemKind } from '@/lib/visionaid';
import type { MobileNet } from '@tensorflow-models/mobilenet';

export interface KnownObjectPhoto {
  id: string;
  name: string;
  kind: string | null;
  imageUrl: string;
}

let localModelPromise: Promise<MobileNet> | undefined;

export function selectKnownObjectReferences(items: readonly KnownObjectPhoto[], limit = 4) {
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
    image.onerror = () => reject(new Error('A saved object photo could not be loaded. Check its storage access and try again.'));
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

async function imageEmbedding(model: MobileNet, image: HTMLVideoElement | HTMLImageElement) {
  const tensor = model.infer(image, true);
  try {
    return Array.from(await tensor.data());
  } finally {
    tensor.dispose();
  }
}

/**
 * Compare saved references with the live frame using a local MobileNet feature
 * embedding. No image is uploaded and no hosted AI credits are consumed.
 * This is a conservative visual-similarity hint, not biometric or guaranteed
 * physical-item identification.
 */
export async function compareKnownObjectsLocally(
  liveFrame: HTMLVideoElement,
  references: readonly KnownObjectPhoto[],
  threshold = 0.9,
): Promise<{ name: string; similarity: number } | null> {
  const selected = selectKnownObjectReferences(references);
  if (!selected.length) throw new Error('There are no saved object photos to compare.');
  if (liveFrame.readyState < 2 || !liveFrame.videoWidth || !liveFrame.videoHeight) {
    throw new Error('Wait until the live camera image is ready, then try again.');
  }

  const [model, liveEmbedding, ...referenceImages] = await Promise.all([
    getLocalFeatureModel(),
    getLocalFeatureModel().then(async model => imageEmbedding(model, liveFrame)),
    ...selected.map(item => loadImage(item.imageUrl)),
  ]);
  let best: { name: string; similarity: number } | null = null;
  for (let index = 0; index < selected.length; index += 1) {
    const image = referenceImages[index];
    if (!image) continue;
    const embedding = await imageEmbedding(model, image);
    const similarity = cosineSimilarity(liveEmbedding, embedding);
    if (!best || similarity > best.similarity) best = { name: selected[index]!.name, similarity };
  }
  return best && best.similarity >= threshold ? best : null;
}
