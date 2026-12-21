type LiteRtRuntime = {
  loadAndCompile: (url: string, options: { accelerator: 'webgpu' | 'wasm' }) => Promise<LiteModel>;
  loadLiteRt: (baseUrl: string, options?: { jspi?: boolean }) => Promise<void>;
  Tensor: new (data: Float32Array, shape: number[]) => LiteTensor;
};

let liteRtRuntime: LiteRtRuntime | undefined;

const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@litertjs/core@2.6.0/wasm/';
const GRAPH_A_URL = 'https://huggingface.co/litert-community/RF-DETR-Nano-LiteRT/resolve/main/rfdetr_graphA_fp16.tflite';
const GRAPH_B_URL = 'https://huggingface.co/litert-community/RF-DETR-Nano-LiteRT/resolve/main/rfdetr_graphB_fp16.tflite';
const MODEL_SIZE = 384;
const PROPOSALS = 576;
const QUERIES = 300;
const HIDDEN = 256;
const CLASSES = 91;
const SCORE_THRESHOLD = 0.42;
const NMS_THRESHOLD = 0.6;

const COCO_LABELS: Record<number, string> = {
  1: 'person', 2: 'bicycle', 3: 'car', 4: 'motorcycle', 5: 'airplane',
  6: 'bus', 7: 'train', 8: 'truck', 9: 'boat', 10: 'traffic light',
  11: 'fire hydrant', 13: 'stop sign', 14: 'parking meter', 15: 'bench',
  16: 'bird', 17: 'cat', 18: 'dog', 19: 'horse', 20: 'sheep', 21: 'cow',
  22: 'elephant', 23: 'bear', 24: 'zebra', 25: 'giraffe', 27: 'backpack',
  28: 'umbrella', 31: 'handbag', 32: 'tie', 33: 'suitcase', 34: 'frisbee',
  35: 'skis', 36: 'snowboard', 37: 'sports ball', 38: 'kite',
  39: 'baseball bat', 40: 'baseball glove', 41: 'skateboard',
  42: 'surfboard', 43: 'tennis racket', 44: 'bottle', 46: 'wine glass',
  47: 'cup', 48: 'fork', 49: 'knife', 50: 'spoon', 51: 'bowl',
  52: 'banana', 53: 'apple', 54: 'sandwich', 55: 'orange', 56: 'broccoli',
  57: 'carrot', 58: 'hot dog', 59: 'pizza', 60: 'donut', 61: 'cake',
  62: 'chair', 63: 'couch', 64: 'potted plant', 65: 'bed',
  67: 'dining table', 70: 'toilet', 72: 'tv', 73: 'laptop', 74: 'mouse',
  75: 'remote', 76: 'keyboard', 77: 'cell phone', 78: 'microwave',
  79: 'oven', 80: 'toaster', 81: 'sink', 82: 'refrigerator', 84: 'book',
  85: 'clock', 86: 'vase', 87: 'scissors', 88: 'teddy bear',
  89: 'hair drier', 90: 'toothbrush',
};

export interface RfDetrDetection {
  class: string;
  score: number;
  bbox: [number, number, number, number];
}

type LiteTensor = {
  moveTo: (device: string) => Promise<{ toTypedArray: () => Float32Array; delete?: () => void }>;
  delete?: () => void;
};
type LiteModel = {
  run: (inputs: unknown[]) => Promise<Array<LiteTensor> & { delete?: () => void }>;
  getInputDetails: () => Array<{ shape: number[] }>;
  getOutputDetails: () => Array<{ shape: number[] }>;
  close?: () => void;
};

let runtimePromise: Promise<void> | undefined;
let detectorPromise: Promise<{ graphA: LiteModel; graphB: LiteModel }> | undefined;

async function ensureRuntime() {
  runtimePromise ??= (async () => {
    const moduleUrl = 'https://cdn.jsdelivr.net/npm/@litertjs/core@2.6.0/+esm';
    liteRtRuntime = await import(/* @vite-ignore */ moduleUrl) as LiteRtRuntime;
    await liteRtRuntime.loadLiteRt(WASM_BASE);
  })().catch(error => {
    runtimePromise = undefined;
    throw error;
  });
  return runtimePromise;
}

async function loadModels() {
  detectorPromise ??= (async () => {
    await ensureRuntime();
    const graphA = await liteRtRuntime!.loadAndCompile(GRAPH_A_URL, { accelerator: 'webgpu' });
    try {
      const graphB = await liteRtRuntime!.loadAndCompile(GRAPH_B_URL, { accelerator: 'wasm' });
      return { graphA, graphB };
    } catch (error) {
      graphA.close?.();
      throw error;
    }
  })().catch(error => {
    detectorPromise = undefined;
    throw error;
  });
  return detectorPromise;
}

function shapeKey(shape: number[]) {
  return shape.join(',');
}

async function readOutput(tensor: LiteTensor): Promise<Float32Array> {
  const cpuTensor = await tensor.moveTo('wasm');
  try {
    return new Float32Array(cpuTensor.toTypedArray());
  } finally {
    cpuTensor.delete?.();
    tensor.delete?.();
  }
}

function preprocess(video: HTMLVideoElement) {
  const canvas = document.createElement('canvas');
  canvas.width = MODEL_SIZE;
  canvas.height = MODEL_SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Could not prepare the camera frame for RF-DETR.');
  context.drawImage(video, 0, 0, MODEL_SIZE, MODEL_SIZE);
  const pixels = context.getImageData(0, 0, MODEL_SIZE, MODEL_SIZE).data;
  const plane = MODEL_SIZE * MODEL_SIZE;
  const input = new Float32Array(3 * plane);
  for (let pixel = 0; pixel < plane; pixel += 1) {
    const offset = pixel * 4;
    input[pixel] = ((pixels[offset] ?? 0) / 255 - 0.485) / 0.229;
    input[plane + pixel] = ((pixels[offset + 1] ?? 0) / 255 - 0.456) / 0.224;
    input[2 * plane + pixel] = ((pixels[offset + 2] ?? 0) / 255 - 0.406) / 0.225;
  }
  return input;
}

function intersectionOverUnion(a: RfDetrDetection, b: RfDetrDetection) {
  const left = Math.max(a.bbox[0], b.bbox[0]);
  const top = Math.max(a.bbox[1], b.bbox[1]);
  const right = Math.min(a.bbox[0] + a.bbox[2], b.bbox[0] + b.bbox[2]);
  const bottom = Math.min(a.bbox[1] + a.bbox[3], b.bbox[1] + b.bbox[3]);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const areaA = a.bbox[2] * a.bbox[3];
  const areaB = b.bbox[2] * b.bbox[3];
  return intersection / Math.max(1e-8, areaA + areaB - intersection);
}

function suppressOverlaps(items: RfDetrDetection[]) {
  const kept: RfDetrDetection[] = [];
  const ordered = [...items].sort((a, b) => b.score - a.score);
  for (const item of ordered) {
    if (!kept.some(other => other.class === item.class && intersectionOverUnion(other, item) > NMS_THRESHOLD)) {
      kept.push(item);
    }
  }
  return kept.slice(0, 12);
}

export async function detectWithRfDetr(video: HTMLVideoElement): Promise<RfDetrDetection[]> {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return [];
  const { graphA, graphB } = await loadModels();
  const input = new liteRtRuntime!.Tensor(preprocess(video), [1, 3, MODEL_SIZE, MODEL_SIZE]);
  const graphAResults = await graphA.run([input]);
  input.delete?.();

  const graphAOutputs = new Map<string, Float32Array>();
  const graphAInfo = graphA.getOutputDetails();
  for (let index = 0; index < graphAInfo.length; index += 1) {
    const tensor = graphAResults[index];
    if (tensor) graphAOutputs.set(shapeKey(graphAInfo[index]!.shape.slice(1)), await readOutput(tensor));
  }
  graphAResults.delete?.();

  const encoderClasses = graphAOutputs.get(`${PROPOSALS},${CLASSES}`);
  const encoderBoxes = graphAOutputs.get(`${PROPOSALS},4`);
  const memory = graphAOutputs.get(`${PROPOSALS},${HIDDEN}`);
  if (!encoderClasses || !encoderBoxes || !memory) {
    throw new Error('RF-DETR returned an unexpected first-stage tensor layout.');
  }

  const proposalScores = new Float32Array(PROPOSALS);
  for (let proposal = 0; proposal < PROPOSALS; proposal += 1) {
    let best = -Infinity;
    for (let category = 0; category < CLASSES; category += 1) {
      best = Math.max(best, encoderClasses[proposal * CLASSES + category] ?? -Infinity);
    }
    proposalScores[proposal] = best;
  }
  const selected = Array.from({ length: PROPOSALS }, (_, index) => index)
    .sort((a, b) => proposalScores[b]! - proposalScores[a]!)
    .slice(0, QUERIES);
  const referencePoints = new Float32Array(QUERIES * 4);
  selected.forEach((proposal, index) => {
    referencePoints.set(encoderBoxes.subarray(proposal * 4, proposal * 4 + 4), index * 4);
  });

  const graphBInputs = graphB.getInputDetails();
  const memoryTensor = new liteRtRuntime!.Tensor(memory, [1, PROPOSALS, HIDDEN]);
  const referenceTensor = new liteRtRuntime!.Tensor(referencePoints, [1, QUERIES, 4]);
  const orderedInputs = graphBInputs.map(detail =>
    shapeKey(detail.shape.slice(1)) === `${PROPOSALS},${HIDDEN}` ? memoryTensor : referenceTensor,
  );
  const graphBResults = await graphB.run(orderedInputs);
  memoryTensor.delete?.();
  referenceTensor.delete?.();

  const graphBOutputs = new Map<string, Float32Array>();
  const graphBInfo = graphB.getOutputDetails();
  for (let index = 0; index < graphBInfo.length; index += 1) {
    const tensor = graphBResults[index];
    if (tensor) graphBOutputs.set(shapeKey(graphBInfo[index]!.shape.slice(1)), await readOutput(tensor));
  }
  graphBResults.delete?.();

  const boxes = graphBOutputs.get(`${QUERIES},4`);
  const logits = graphBOutputs.get(`${QUERIES},${CLASSES}`);
  if (!boxes || !logits) throw new Error('RF-DETR returned an unexpected second-stage tensor layout.');

  const detections: RfDetrDetection[] = [];
  for (let query = 0; query < QUERIES; query += 1) {
    let bestClass = 0;
    let bestLogit = -Infinity;
    for (let category = 1; category < CLASSES; category += 1) {
      const value = logits[query * CLASSES + category] ?? -Infinity;
      if (value > bestLogit) { bestLogit = value; bestClass = category; }
    }
    const score = 1 / (1 + Math.exp(-bestLogit));
    const label = COCO_LABELS[bestClass];
    if (!label || score < SCORE_THRESHOLD) continue;
    const cx = boxes[query * 4] ?? 0;
    const cy = boxes[query * 4 + 1] ?? 0;
    const width = boxes[query * 4 + 2] ?? 0;
    const height = boxes[query * 4 + 3] ?? 0;
    detections.push({
      class: label,
      score,
      bbox: [
        Math.max(0, (cx - width / 2) * video.videoWidth),
        Math.max(0, (cy - height / 2) * video.videoHeight),
        Math.max(0, Math.min(1, width) * video.videoWidth),
        Math.max(0, Math.min(1, height) * video.videoHeight),
      ],
    });
  }
  return suppressOverlaps(detections);
}

