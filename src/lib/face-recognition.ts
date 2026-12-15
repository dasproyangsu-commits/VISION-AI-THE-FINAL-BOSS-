export interface FaceDescriptorCandidate {
  id: string;
  name: string;
  descriptor: readonly number[];
}

export interface FaceMatch {
  id: string;
  name: string;
  similarity: number;
}

export function selectFamiliarFaceMatch(
  target: readonly number[],
  candidates: readonly FaceDescriptorCandidate[],
  similarity: (left: readonly number[], right: readonly number[]) => number,
  minimumSimilarity = 0.65,
  minimumMargin = 0.08,
): FaceMatch | undefined {
  const bestByPerson = new Map<string, FaceMatch>();
  for (const candidate of candidates) {
    if (candidate.descriptor.length === 0 || candidate.descriptor.some(value => !Number.isFinite(value))) continue;
    const score = similarity(target, candidate.descriptor);
    if (!Number.isFinite(score)) continue;
    const previous = bestByPerson.get(candidate.id);
    if (!previous || score > previous.similarity) {
      bestByPerson.set(candidate.id, { id: candidate.id, name: candidate.name, similarity: score });
    }
  }
  const ranked = [...bestByPerson.values()].sort((a, b) => b.similarity - a.similarity);
  const best = ranked[0];
  if (!best || best.similarity < minimumSimilarity) return undefined;
  const runnerUp = ranked[1];
  if (runnerUp && best.similarity - runnerUp.similarity < minimumMargin) return undefined;
  return best;
}

interface KnownFacePhoto {
  id: string;
  name: string;
  imageUrl: string;
}

interface FaceVector extends FaceDescriptorCandidate {}

let humanPromise: Promise<InstanceType<(typeof import('@vladmandic/human'))['Human']>> | undefined;
const knownFaceVectors = new Map<string, Promise<FaceVector | undefined>>();

async function getHuman() {
  if (!humanPromise) {
    humanPromise = import('@vladmandic/human').then(async ({ Human }) => {
      const human = new Human({
        modelBasePath: '/models/familiar-faces',
        debug: false,
        warmup: 'none',
        face: {
          enabled: true,
          detector: { enabled: true, minConfidence: 0.65, minSize: 56, maxDetected: 8, rotation: true },
          mesh: { enabled: true, keepInvalid: false },
          description: { enabled: true, minConfidence: 0.65 },
          iris: { enabled: false },
          emotion: { enabled: false },
          antispoof: { enabled: false },
          liveness: { enabled: false },
          gear: { enabled: false },
          attention: { enabled: false },
        },
        body: { enabled: false },
        hand: { enabled: false },
        object: { enabled: false },
        gesture: { enabled: false },
        segmentation: { enabled: false },
      });
      await human.load();
      return human;
    }).catch(error => {
      humanPromise = undefined;
      throw error;
    });
  }
  return humanPromise;
}

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('A saved photo could not be loaded.'));
    image.src = url;
  });
}

async function imageInput(source: HTMLVideoElement | string): Promise<HTMLVideoElement | HTMLImageElement> {
  return typeof source === 'string' ? loadImage(source) : source;
}

function getKnownFaceVector(person: KnownFacePhoto, human: Awaited<ReturnType<typeof getHuman>>) {
  const key = `${person.id}:${person.imageUrl}`;
  let vector = knownFaceVectors.get(key);
  if (!vector) {
    vector = (async () => {
      try {
        const result = await human.detect(await loadImage(person.imageUrl));
        const face = result.face.length === 1 ? result.face[0] : undefined;
        return face && face.score >= 0.65 && face.embedding?.length
          ? { id: person.id, name: person.name, descriptor: face.embedding }
          : undefined;
      } catch {
        return undefined;
      }
    })();
    knownFaceVectors.set(key, vector);
    if (knownFaceVectors.size > 64) {
      const oldest = knownFaceVectors.keys().next().value;
      if (oldest) knownFaceVectors.delete(oldest);
    }
  }
  return vector;
}

export async function identifyFamiliarFaces(
  source: HTMLVideoElement | string,
  people: readonly KnownFacePhoto[],
): Promise<string> {
  const human = await getHuman();
  const scene = await human.detect(await imageInput(source));
  const visibleFaces = scene.face.filter(face => face.score >= 0.65 && face.embedding?.length);
  if (!visibleFaces.length) return 'I could not find a clear face in this image.';
  if (!people.length) return 'There are no saved people to compare with yet.';

  const known = (await Promise.all(people.map(person => getKnownFaceVector(person, human))))
    .filter((person): person is FaceVector => !!person);
  if (!known.length) return 'I could not read a single clear face from your saved People photos.';

  const matches = visibleFaces.map(face => selectFamiliarFaceMatch(
    face.embedding ?? [],
    known.map(person => ({ ...person, descriptor: person.descriptor })),
    (left, right) => human.match.similarity(left as number[], right as number[]),
  ));
  const names = [...new Set(matches.flatMap(match => match ? [match.name] : []))];
  const unknownCount = matches.filter(match => !match).length;
  if (!names.length) return 'I found a face, but could not confidently match it to your saved people.';
  const suggestion = names.length === 1 ? `Possible match: ${names[0]}.` : `Possible matches: ${names.join(', ')}.`;
  return unknownCount ? `${suggestion} I could not confidently match ${unknownCount} other face${unknownCount === 1 ? '' : 's'}. Confirm the name directly.` : `${suggestion} Confirm the name directly.`;
}

