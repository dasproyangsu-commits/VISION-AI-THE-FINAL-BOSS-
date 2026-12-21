import { useEffect, useRef, useState } from 'react';
import type { DetectedObject, ObjectDetection } from '@tensorflow-models/coco-ssd';
import { hasDeviceMotion, hasVisualMotion, isFrameInFocus } from '@/lib/camera';
import { detectWithRfDetr } from '@/lib/rfdetr-nano';

const DETECTION_CANDIDATES = 12;
const DETECTION_MIN_SCORE = 0.4;
const MOTION_THROTTLE_MS = 1500;
const RF_DETR_INTERVAL_MS = 7000;

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)} seconds`)), ms);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function detectionIoU(a: DetectedObject, b: DetectedObject) {
  const left = Math.max(a.bbox[0], b.bbox[0]);
  const top = Math.max(a.bbox[1], b.bbox[1]);
  const right = Math.min(a.bbox[0] + a.bbox[2], b.bbox[0] + b.bbox[2]);
  const bottom = Math.min(a.bbox[1] + a.bbox[3], b.bbox[1] + b.bbox[3]);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const areaA = a.bbox[2] * a.bbox[3];
  const areaB = b.bbox[2] * b.bbox[3];
  return intersection / Math.max(1e-8, areaA + areaB - intersection);
}

function mergeDetectorResults(primary: DetectedObject[], secondary: DetectedObject[]) {
  const merged: DetectedObject[] = [];
  for (const item of [...primary, ...secondary].sort((a, b) => b.score - a.score)) {
    if (!merged.some(existing => existing.class === item.class && detectionIoU(existing, item) > 0.55)) {
      merged.push(item);
    }
  }
  return merged.slice(0, DETECTION_CANDIDATES);
}

type FocusTrackCapabilities = MediaTrackCapabilities & { focusMode?: string[] };
type FocusConstraintSet = MediaTrackConstraintSet & { focusMode?: string };
type TorchCapabilities = MediaTrackCapabilities & { torch?: boolean };
type TorchConstraintSet = MediaTrackConstraintSet & { torch?: boolean };

async function applyAutoFocus(track: MediaStreamTrack | undefined): Promise<string> {
  if (!track || typeof track.getCapabilities !== 'function') return 'standard';
  try {
    const caps = track.getCapabilities() as FocusTrackCapabilities;
    const modes = caps.focusMode ?? [];
    const mode = modes.includes('continuous') ? 'continuous' : modes.includes('single-shot') ? 'single-shot' : '';
    if (!mode) return 'standard';
    await track.applyConstraints({ advanced: [{ focusMode: mode } as FocusConstraintSet] });
    return mode;
  } catch {
    return 'standard';
  }
}

export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const lastMotionAt = useRef(0);
  const focusModeRef = useRef('standard');
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [detections, setDetections] = useState<DetectedObject[]>([]);
  const [rfDetrStatus, setRfDetrStatus] = useState('');
  const primaryDetections = useRef<DetectedObject[]>([]);
  const rfDetections = useRef<DetectedObject[]>([]);
  function publishDetections() {
    setDetections(mergeDetectorResults(primaryDetections.current, rfDetections.current));
  }
  const [detecting, setDetecting] = useState(false);
  const [movementDetected, setMovementDetected] = useState(false);
  const [movementCount, setMovementCount] = useState(0);
  const [detectionStatus, setDetectionStatus] = useState('');
  const [focusStatus, setFocusStatus] = useState('');
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [torchError, setTorchError] = useState('');

  function stop() {
    generation.current += 1;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    lastMotionAt.current = 0;
    focusModeRef.current = 'standard';
    setTorchOn(false); setTorchAvailable(false); setTorchError('');
    primaryDetections.current = [];
    rfDetections.current = [];
    setActive(false); setStarting(false); setDetecting(false); setMovementDetected(false); setMovementCount(0); setDetections([]); setDetectionStatus(''); setRfDetrStatus(''); setFocusStatus('');
  }

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    if (typeof track.getCapabilities !== 'function') {
      setTorchError('Flashlight control is not supported on this device.');
      return;
    }
    const capabilities = track.getCapabilities() as TorchCapabilities;
    if (!capabilities.torch) {
      setTorchAvailable(false);
      setTorchError('This camera does not expose flashlight control.');
      return;
    }
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as TorchConstraintSet] });
      setTorchOn(next);
      setTorchError('');
    } catch {
      setTorchError('Could not change the flashlight. Try closing and reopening the camera.');
    }
  }

  async function refocus() {
    const track = stream.current?.getVideoTracks()[0];
    if (!track) return;
    const mode = await applyAutoFocus(track);
    focusModeRef.current = mode;
    setFocusStatus(mode === 'continuous' ? 'Refocusing with continuous autofocus…' : 'Refocus requested…');
  }

  async function start() {
    if (starting || active) return;
    setStarting(true); setError('');
    const current = ++generation.current;
    try {
      const motionEvent = typeof DeviceMotionEvent !== 'undefined'
        ? (DeviceMotionEvent as typeof DeviceMotionEvent & { requestPermission?: () => Promise<'granted' | 'denied'> })
        : undefined;
      if (motionEvent?.requestPermission) {
        // Motion permission is optional. Never let a WebView motion-permission
        // prompt or unresolved promise prevent the actual camera from opening.
        await Promise.race([
          motionEvent.requestPermission().catch(() => 'denied' as const),
          new Promise<'denied'>(resolve => setTimeout(() => resolve('denied'), 800)),
        ]);
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera API is unavailable. Open the installed Vision AI app and check that its WebView has camera permission.');
      }
      // Use a modest resolution first for compatibility with Android WebView
      // camera providers. Some devices never resolve high-resolution requests.
      const cameraRequest = navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      let cameraTimeout: ReturnType<typeof setTimeout> | undefined;
      let media: MediaStream;
      try {
        media = await Promise.race([
          cameraRequest,
          new Promise<never>((_, reject) => {
            cameraTimeout = setTimeout(
              () => reject(new Error('Android did not finish opening the camera within 15 seconds. Close other apps using the camera, then retry.')),
              15000,
            );
          }),
        ]);
      } catch (requestError) {
        // If Android grants the camera late, immediately release that stream.
        void cameraRequest.then(lateStream => lateStream.getTracks().forEach(track => track.stop())).catch(() => {});
        throw requestError;
      } finally {
        if (cameraTimeout) clearTimeout(cameraTimeout);
      }
      if (current !== generation.current) {media.getTracks().forEach(track => track.stop()); return;}
      stream.current = media;
      const element = video.current;
      if (!element) {stop(); return;}
      // Keep the preview element mounted and renderable while playback starts.
      // Android WebView can stall play() when the video has the HTML hidden attribute.
      element.autoplay = true;
      element.muted = true;
      element.playsInline = true;
      element.srcObject = media;
      let playTimeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          element.play(),
          new Promise<never>((_, reject) => {
            playTimeout = setTimeout(
              () => reject(new Error('The camera opened, but its video preview did not start within 10 seconds. Close other camera apps and retry.')),
              10000,
            );
          }),
        ]);
      } finally {
        if (playTimeout) clearTimeout(playTimeout);
      }
      if (current !== generation.current) return;
      // Show the live preview as soon as HTML video playback starts. Optional
      // camera controls must never block activation: some Android WebViews hang
      // while applying focus constraints even though the camera stream is live.
      const videoTrack = media.getVideoTracks()[0];
      lastMotionAt.current = 0;
      setActive(true);
      setMovementDetected(false);
      setDetecting(true);
      setDetectionStatus('Loading on-device object detector…');
      setFocusStatus('Camera active · checking autofocus…');
      setStarting(false);
      media.getVideoTracks().forEach(track => {track.onended = stop;});

      void (async () => {
        const focusMode = await Promise.race([
          applyAutoFocus(videoTrack),
          new Promise<string>(resolve => setTimeout(() => resolve('standard'), 1500)),
        ]);
        if (current !== generation.current) return;
        focusModeRef.current = focusMode;
        setFocusStatus(focusMode === 'continuous' ? 'Checking focus · continuous autofocus enabled' : 'Camera active · standard focus');
        let torch = false;
        try {
          torch = typeof videoTrack?.getCapabilities === 'function'
            ? Boolean((videoTrack.getCapabilities() as TorchCapabilities).torch)
            : false;
        } catch {
          torch = false;
        }
        if (current === generation.current) {
          setTorchAvailable(torch);
          setTorchOn(false);
          setTorchError('');
        }
      })();
    } catch (e) {
      if (current === generation.current) {
        const detail = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
        stop();
        setError(e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Camera access was denied. Allow it in your browser settings, or use a photo.'
          : `Camera startup failed — ${detail.slice(0, 180)}`);
      }
    } finally {if (current === generation.current) setStarting(false);}
  }

  useEffect(() => () => {
    generation.current += 1;
    stream.current?.getTracks().forEach(track => track.stop());
  }, []);

  useEffect(() => {
    if (!active) return;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 96;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let prevFrame: Uint8ClampedArray | null = null;

    function triggerMovement() {
      const now = Date.now();
      if (now - lastMotionAt.current < MOTION_THROTTLE_MS) return;
      lastMotionAt.current = now;
      setMovementDetected(true);
      setDetecting(true);
      setMovementCount(count => count + 1);
    }

    function onDeviceMotion(event: DeviceMotionEvent) {
      if (hasDeviceMotion(event.acceleration)) triggerMovement();
    }

    window.addEventListener('devicemotion', onDeviceMotion);
    const timer = setInterval(() => {
      if (!ctx || !video.current || video.current.readyState < 2) return;
      ctx.drawImage(video.current, 0, 0, canvas.width, canvas.height);
      const currentFrame = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const inFocus = isFrameInFocus(currentFrame, canvas.width, canvas.height);
      const modeLabel = focusModeRef.current === 'continuous' ? ' · continuous autofocus' : '';
      setFocusStatus(inFocus ? `Focus clear${modeLabel}` : `Camera looks soft — hold steady or tap Refocus${modeLabel}`);
      if (prevFrame && hasVisualMotion(prevFrame, currentFrame)) {
        triggerMovement();
      }
      prevFrame = new Uint8ClampedArray(currentFrame);
    }, 400);

    return () => {
      window.removeEventListener('devicemotion', onDeviceMotion);
      clearInterval(timer);
    };
  }, [active]);

  useEffect(() => {
    if (!active || !detecting) {
      primaryDetections.current = [];
      rfDetections.current = [];
      setDetections([]);
      setRfDetrStatus('');
      return;
    }
    let cancelled = false;
    let model: ObjectDetection | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastRfDetrAt = 0;
    let rfDetrBusy = false;
    setDetectionStatus('Movement sensed — starting live object detection…');
    async function detect() {
      if (cancelled || !model) return;
      try {
        if (video.current && video.current.readyState >= 2) {
          const result = await model.detect(video.current, DETECTION_CANDIDATES, DETECTION_MIN_SCORE);
          if (cancelled) {model.dispose(); return;}
          primaryDetections.current = result;
          publishDetections();
          setDetectionStatus('Stage 1/2: COCO-SSD analysis complete');

          // Run the second detector only after COCO-SSD finishes on this frame.
          // Keep the slower RF-DETR pass throttled so the camera preview remains responsive.
          if ('gpu' in navigator && !rfDetrBusy && Date.now() - lastRfDetrAt >= RF_DETR_INTERVAL_MS) {
            rfDetrBusy = true;
            lastRfDetrAt = Date.now();
            setRfDetrStatus('Stage 2/2: RF-DETR verifying the same live view…');
            try {
              const secondStage = await detectWithRfDetr(video.current);
              if (!cancelled) {
                rfDetections.current = secondStage as DetectedObject[];
                publishDetections();
                setRfDetrStatus(`RF-DETR completed (${secondStage.length} candidates); highest-confidence result selected`);
              }
            } catch (error) {
              if (!cancelled) {
                const detail = error instanceof Error ? error.message : 'Unknown RF-DETR error';
                setRfDetrStatus(`RF-DETR unavailable: ${detail.slice(0, 110)}; using COCO-SSD results`);
              }
            } finally {
              rfDetrBusy = false;
            }
          }
        }
        if (!cancelled) timer = setTimeout(() => void detect(), 1000);
      } catch (error) {
        if (!cancelled) {
          const detail = error instanceof Error ? error.message : 'Unknown inference error';
          setDetectionStatus(`On-device object detection failed: ${detail.slice(0, 140)}. The app will retry.`);
          timer = setTimeout(() => void detect(), 2500);
        }
      }
    }



    if ('gpu' in navigator) {
      setRfDetrStatus('RF-DETR second-stage model will run after COCO-SSD (first download about 56 MB)…');
    } else {
      setRfDetrStatus('WebGPU unavailable; COCO-SSD remains active');
    }
    void (async () => {
      try {
        setDetectionStatus('Preparing the on-device AI engine…');
        const tf = await withTimeout(import('@tensorflow/tfjs'), 12000, 'TensorFlow import');
        // Android WebView may report WebGL support but fail to initialise its
        // graphics context. Try WebGL first, then explicitly fall back to CPU.
        let backend = '';
        try {
          await withTimeout(tf.setBackend('webgl'), 10000, 'WebGL backend initialisation');
          await withTimeout(tf.ready(), 10000, 'TensorFlow readiness');
          backend = tf.getBackend();
        } catch {
          await withTimeout(tf.setBackend('cpu'), 10000, 'CPU backend initialisation');
          await withTimeout(tf.ready(), 10000, 'TensorFlow CPU readiness');
          backend = tf.getBackend();
        }
        if (!backend) throw new Error('TensorFlow could not initialise WebGL or CPU.');
        setDetectionStatus(`Loading COCO-SSD model on ${backend.toUpperCase()}…`);
        const coco = await withTimeout(import('@tensorflow-models/coco-ssd'), 15000, 'COCO-SSD import');
        const pendingModel = coco.load({base: 'mobilenet_v2'});
        model = await withTimeout(pendingModel, 60000, 'COCO-SSD model download');
        if (cancelled) {model.dispose(); return;}
        setDetectionStatus(`COCO-SSD ready · ${backend.toUpperCase()} inference`);
        await detect();
      } catch (error) {
        if (!cancelled) {
          const detail = error instanceof Error ? error.message : 'Unknown model loading error';
          setDetectionStatus(`On-device object detector could not load: ${detail.slice(0, 140)}. Check model access and retry by reopening the camera.`);
        }
      }
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      /* Dispose after pending inference has settled. */
      if (model) void model.dispose();
    };
  }, [active, detecting]);
  return {video, active, starting, error, start, stop, refocus, detections, detecting, movementDetected, movementCount, detectionStatus: rfDetrStatus ? `${detectionStatus} · ${rfDetrStatus}` : detectionStatus, focusStatus, torchAvailable, torchOn, torchError, toggleTorch};
}