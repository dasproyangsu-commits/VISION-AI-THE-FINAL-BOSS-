type TesseractWorker = {
  recognize: (image: string) => Promise<{ data: { text?: string } }>;
  terminate: () => Promise<unknown>;
};
type TesseractModule = {
  createWorker: (language: string, oem: number, options: {
    workerPath: string;
    corePath: string;
    langPath: string;
    logger?: (event: { status?: string; progress?: number }) => void;
  }) => Promise<TesseractWorker>;
};

const TESSERACT_VERSION = '6.0.1';
let workerPromise: Promise<TesseractWorker> | undefined;

async function getWorker(): Promise<TesseractWorker> {
  workerPromise ??= (async () => {
    const moduleUrl = `https://cdn.jsdelivr.net/npm/tesseract.js@${TESSERACT_VERSION}/dist/tesseract.esm.min.js`;
    const tesseract = await import(/* @vite-ignore */ moduleUrl) as TesseractModule;
    return tesseract.createWorker('eng', 1, {
      workerPath: `https://cdn.jsdelivr.net/npm/tesseract.js@${TESSERACT_VERSION}/dist/worker.min.js`,
      corePath: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0/tesseract-core.wasm.js',
      langPath: 'https://tessdata.projectnaptha.com/4.0.0',
    });
  })().catch(error => {
    workerPromise = undefined;
    throw error;
  });
  return workerPromise;
}

/** Recognise English text locally in the browser; no image is sent to an AI API. */
export async function readTextLocally(image: string): Promise<string> {
  if (!image.startsWith('data:image/')) throw new Error('The selected image could not be read. Please choose another image.');
  const worker = await getWorker();
  try {
    const result = await worker.recognize(image);
    return result.data.text ?? '';
  } catch (error) {
    // A failed worker can become permanently unusable; terminate it and allow a clean retry.
    workerPromise = undefined;
    await worker.terminate().catch(() => undefined);
    throw new Error(error instanceof Error ? `On-device text recognition failed: ${error.message}` : 'On-device text recognition failed. Please retry.');
  }
}
