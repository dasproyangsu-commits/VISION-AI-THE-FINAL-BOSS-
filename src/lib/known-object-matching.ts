import { normalizeKnownItemKind } from '@/lib/visionaid';

export interface KnownObjectPhoto {
  id: string;
  name: string;
  kind: string | null;
  imageUrl: string;
}

export function selectKnownObjectReferences(items: readonly KnownObjectPhoto[], limit = 4) {
  return items.filter(item => normalizeKnownItemKind(item.kind) === 'object' && !!item.imageUrl)
    .slice(0, Math.max(0, limit));
}

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('A saved object photo could not be loaded.'));
    image.src = source;
  });
}

/** Compose a temporary comparison frame for the existing authenticated vision service. */
export async function createKnownObjectComparisonImage(
  liveFrame: HTMLVideoElement,
  references: readonly KnownObjectPhoto[],
): Promise<{ image: string; labels: string[] }> {
  const selected = selectKnownObjectReferences(references);
  if (!selected.length) throw new Error('There are no saved object photos to compare.');
  if (liveFrame.readyState < 2 || !liveFrame.videoWidth || !liveFrame.videoHeight) {
    throw new Error('Wait until the live camera image is ready, then try again.');
  }
  const loaded = await Promise.all(selected.map(async item => ({ item, image: await loadImage(item.imageUrl) })));
  const canvas = document.createElement('canvas');
  const liveWidth = 640;
  const liveHeight = 480;
  const referenceWidth = 320;
  const referenceHeight = 160;
  canvas.width = liveWidth + referenceWidth;
  canvas.height = Math.max(liveHeight, loaded.length * referenceHeight);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The comparison image could not be prepared.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(liveFrame, 0, 0, liveWidth, liveHeight);
  context.fillStyle = '#111111';
  context.font = 'bold 18px sans-serif';
  context.fillText('LIVE CAMERA', 12, 24);
  loaded.forEach(({ item, image }, index) => {
    const top = index * referenceHeight;
    const scale = Math.min((referenceWidth - 16) / image.width, (referenceHeight - 42) / image.height);
    context.drawImage(image, liveWidth + 8, top + 30, image.width * scale, image.height * scale);
    context.fillStyle = '#111111';
    context.font = 'bold 14px sans-serif';
    context.fillText(`${index + 1}. ${item.name.slice(0, 32)}`, liveWidth + 8, top + 20);
  });
  return {
    image: canvas.toDataURL('image/jpeg', 0.78),
    labels: loaded.map(({ item }, index) => `${index + 1}: ${item.name}`),
  };
}
