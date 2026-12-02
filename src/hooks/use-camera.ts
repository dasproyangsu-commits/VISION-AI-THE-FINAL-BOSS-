import { useEffect, useRef, useState } from 'react';
import type { DetectedObject, ObjectDetection } from '@tensorflow-models/coco-ssd';

export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const [active, setActive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [detections, setDetections] = useState<DetectedObject[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [detectionStatus, setDetectionStatus] = useState('');

  function stop() {
    generation.current += 1;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setActive(false); setStarting(false); setDetecting(false); setDetections([]);
  }
  async function start() {
    if (starting || active) return;
    setStarting(true); setError('');
    const current = ++generation.current;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not supported in this browser.');
      const media = await navigator.mediaDevices.getUserMedia({video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}}, audio: false});
      if (current !== generation.current) {media.getTracks().forEach(track => track.stop()); return;}
      stream.current = media;
      const element = video.current;
      if (!element) {stop(); return;}
      element.srcObject = media;
      await element.play();
      if (current !== generation.current) return;
      setActive(true); setDetecting(true);
      media.getVideoTracks().forEach(track => {track.onended = stop;});
    } catch (e) {
      if (current === generation.current) {
        stop(); setError(e instanceof DOMException && e.name === 'NotAllowedError' ? 'Camera access was denied. Allow it in your browser settings, or use a photo.' : 'The camera could not start. Check access, close other camera apps, and try again.');
      }
    } finally {if (current === generation.current) setStarting(false);}
  }

  useEffect(() => () => {
    generation.current += 1;
    stream.current?.getTracks().forEach(track => track.stop());
  }, []);

  useEffect(() => {
    if (!active || !detecting) {setDetections([]); return;}
    let cancelled = false;
    let model: ObjectDetection | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setDetectionStatus('Loading object detection…');
    async function detect() {
      if (cancelled || !model) return;
      try {
        if (video.current && video.current.readyState >= 2) {
          const result = await model.detect(video.current, 12, 0.65);
          if (cancelled) {model.dispose(); return;}
          setDetections(result); setDetectionStatus('Local object detection active');
        }
        if (!cancelled) timer = setTimeout(() => void detect(), 1000);
      } catch {
        if (!cancelled) setDetectionStatus('Object detection unavailable. Scene descriptions and text reading are still available.');
      }
    }
    void (async () => {
      try {
        const tf = await import('@tensorflow/tfjs');
        await tf.ready();
        const coco = await import('@tensorflow-models/coco-ssd');
        model = await coco.load({base: 'lite_mobilenet_v2'});
        if (cancelled) {model.dispose(); return;}
        await detect();
      } catch {if (!cancelled) setDetectionStatus('Object detection could not load. Check your connection; you can still request a scene description.');}
    })();
    return () => {cancelled = true; if (timer) clearTimeout(timer); /* Dispose after pending inference has settled. */ if (model) void model.dispose();};
  }, [active, detecting]);
  return {video, active, starting, error, start, stop, detections, detecting, setDetecting, detectionStatus};
}