import { createFileRoute } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Camera, CameraOff, BookOpen, Volume2, Mic, MicOff, Maximize, Minimize, ImagePlus, Focus, Flashlight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { useAuth } from '@/components/auth-provider';
import { useCamera } from '@/hooks/use-camera';
import { usePersonal } from '@/hooks/use-personal';
import { useVoiceAssistant } from '@/components/voice-assistant-provider';
import { useDistanceSensors } from '@/components/distance-sensor-provider';
import { captureFrame, formatShortDetections, imageFromFile } from '@/lib/camera';
import { compareKnownObjectsLocally, selectKnownObjectReferences } from '@/lib/known-object-matching';
import { readTextLocally } from '@/lib/local-ocr';
import { pageMeta, speak } from '@/lib/visionaid';

const AUTO_DESCRIPTION_COOLDOWN_MS = 9000;
const SHORT_SCENE_PROMPT = 'Describe the objects detected by the two on-device models.';

export const Route = createFileRoute('/guidance')({
  head: () => pageMeta('Live guidance', 'Movement-activated live object detection, short spoken descriptions, and text reading.'),
  component: Guidance,
});

function Guidance() {
  const {user} = useAuth();
  const personal = usePersonal();
  const camera = useCamera();
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(false);
  const [photo, setPhoto] = useState('');
  const lastAnnouncedDetection = useRef('');
  const lastDetectionSeenAt = useRef(0);
  const lastAutoDescribe = useRef(0);
  const lastDescribedMovementCount = useRef(0);
  const busyRef = useRef(busy);
  const detectionsRef = useRef(camera.detections);
  detectionsRef.current = camera.detections;
  const objectMatchRunning = useRef(false);
  const lastObjectMatchAt = useRef(0);
  const lastObjectMatch = useRef('');
  busyRef.current = busy;
  const speechEnabled = personal.data?.profile.spoken_feedback ?? true;
  const shortDetections = useMemo(
    () => formatShortDetections(camera.detections, camera.video.current?.videoWidth ?? 1),
    [camera.detections, camera.video],
  );
  const bestDetection = useMemo(
    () => [...camera.detections].sort((a, b) => b.score - a.score)[0],
    [camera.detections],
  );
  const bestDetectionPosition = bestDetection
    ? (bestDetection.bbox[0] + bestDetection.bbox[2] / 2) / Math.max(1, camera.video.current?.videoWidth ?? 1) < 1 / 3
      ? 'left'
      : (bestDetection.bbox[0] + bestDetection.bbox[2] / 2) / Math.max(1, camera.video.current?.videoWidth ?? 1) > 2 / 3
        ? 'right'
        : 'center'
    : '';
  const knownObjects = useMemo(
    () => selectKnownObjectReferences(personal.data?.items ?? []),
    [personal.data?.items],
  );
  const voice = useVoiceAssistant();
  const distanceSensors = useDistanceSensors();
  const distanceIsFresh = Boolean(
    distanceSensors.connected && distanceSensors.reading &&
    Date.now() - distanceSensors.reading.receivedAt <= 3500
  );
  const preferredSensor = bestDetectionPosition === 'left' ? 'left' : bestDetectionPosition === 'right' ? 'right' : 'center';
  const availableDistances = distanceIsFresh && distanceSensors.reading
    ? ([
        { side: preferredSensor, value: distanceSensors.reading[preferredSensor] },
        ...(['left', 'center', 'right'] as const).filter(side => side !== preferredSensor).map(side => ({ side, value: distanceSensors.reading?.[side] ?? null })),
      ]).filter((entry): entry is { side: 'left' | 'center' | 'right'; value: number } =>
        typeof entry.value === 'number' && Number.isFinite(entry.value) && entry.value >= 2 && entry.value <= 300
      )
    : [];
  const selectedDistance = availableDistances[0];
  const hasMeasuredDistance = Boolean(selectedDistance);
  const combinedDetectionMessage = bestDetection && selectedDistance
    ? bestDetection.class + ' detected, ' + Math.round(bestDetection.score * 100) + ' percent confidence, ' + selectedDistance.value + ' centimetres away, measured by the ' + selectedDistance.side + ' ultrasonic sensor.'
    : '';

  const analyze = useCallback(async (readText = false, _request = SHORT_SCENE_PROMPT, _short = false, imageOverride?: string) => {
    if (busy || objectMatchRunning.current) return;
    setBusy(true);
    setAnswer('');
    try {
      if (readText) {
        const image = imageOverride ?? (camera.active && camera.video.current ? captureFrame(camera.video.current) : photo);
        if (!image) throw new Error('Start the camera or choose a photo first.');
        const recognized = await readTextLocally(image);
        const text = recognized.trim();
        const message = text
          ? `Text detected on your device:\n${text}`
          : 'I could not find clearly readable text. Move closer, hold the camera steady, and improve the lighting.';
        setAnswer(message);
        if (speechEnabled) speak(message);
        return;
      }
      const message = bestDetection
        ? combinedDetectionMessage || `${bestDetection.class} detected, ${Math.round(bestDetection.score * 100)} percent confidence. Waiting for a fresh ${bestDetectionPosition} ultrasonic distance reading.`
        : `No object has been identified yet. ${camera.detectionStatus || 'The models are still loading.'} Keep the camera steady, improve the lighting, and point it clearly at the object.`;
      setAnswer(message);
      // Object-and-distance speech is handled by one deduplicated live announcement effect below.
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unknown local processing error';
      const message = `On-device processing could not complete: ${detail.slice(0, 160)}.`;
      setAnswer(message);
      if (speechEnabled) speak(message);
    } finally {
      setBusy(false);
    }
  }, [bestDetection, bestDetectionPosition, busy, camera.active, camera.detectionStatus, camera.video, combinedDetectionMessage, photo, speechEnabled]);

  const compareKnownObjects = useCallback(async (announceNoMatch = false) => {
    const video = camera.video.current;
    if (!user || !camera.active || !video || !knownObjects.length || busyRef.current || objectMatchRunning.current) return;
    objectMatchRunning.current = true;
    if (announceNoMatch) setAnswer('Comparing the live camera with your saved object photos…');
    try {
      const match = await compareKnownObjectsLocally(video, knownObjects, 0.78, detectionsRef.current);
      if (match && match.name !== lastObjectMatch.current) {
        const message = `Possible saved-object match: ${match.name}. Local visual similarity ${Math.round(match.similarity * 100)}%. Please verify visually; this is not a confirmed identity.`;
        lastObjectMatch.current = match.name;
        setAnswer(message);
        if (speechEnabled) speak(message);
      } else if (announceNoMatch) {
        const message = 'I could not confidently match a saved object in this camera view. Try moving closer, improving the lighting, or changing the angle.';
        setAnswer(message);
        if (speechEnabled) speak(message);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Unknown comparison error';
      const message = `On-device saved-object comparison failed: ${detail.slice(0, 180)}. Check that the saved photo is available and try again.`;
      setAnswer(message);
      if (speechEnabled) speak(message);
    } finally { objectMatchRunning.current = false; }
  }, [camera.active, camera.video, knownObjects, speechEnabled, user]);
  useEffect(() => {
    const handleQuestion = (event: Event) => {
      const request = (event as CustomEvent<string>).detail?.trim();
      if (!request || busy) return;
      void analyze(/read.*text|read.*words/i.test(request), request, true);
    };
    window.addEventListener('visionaid:voice-question', handleQuestion);
    return () => window.removeEventListener('visionaid:voice-question', handleQuestion);
  }, [analyze, busy]);

  useEffect(() => {
    if (!camera.active || !camera.movementDetected || camera.movementCount === 0 || busy) return;
    if (camera.movementCount === lastDescribedMovementCount.current) return;
    const now = Date.now();
    if (now - lastAutoDescribe.current < AUTO_DESCRIPTION_COOLDOWN_MS) return;
    lastDescribedMovementCount.current = camera.movementCount;
    lastAutoDescribe.current = now;
    void analyze(false, SHORT_SCENE_PROMPT, true);
  }, [analyze, busy, camera.active, camera.movementCount, camera.movementDetected, user]);

  useEffect(() => {
    if (!user || !camera.active || !knownObjects.length) return;
    // Keep checking even when the phone and object are stationary. Movement-only
    // triggers can miss an object that is already in view when guidance starts.
    const attemptComparison = () => {
      const video = camera.video.current;
      if (!video || video.readyState < 2 || busyRef.current || objectMatchRunning.current) return;
      if (Date.now() - lastObjectMatchAt.current < 4500) return;
      lastObjectMatchAt.current = Date.now();
      void compareKnownObjects();
    };
    const initial = window.setTimeout(attemptComparison, 1200);
    const interval = window.setInterval(attemptComparison, 5000);
    return () => { window.clearTimeout(initial); window.clearInterval(interval); };
  }, [user, camera.active, camera.video, knownObjects, compareKnownObjects]);
  useEffect(() => {
    if (!camera.active) { lastAutoDescribe.current = 0; lastDescribedMovementCount.current = 0; lastAnnouncedDetection.current = ''; lastDetectionSeenAt.current = 0; lastObjectMatchAt.current = 0; lastObjectMatch.current = ''; }
  }, [camera.active]);

  useEffect(() => {
    if (!camera.active) {
      lastAnnouncedDetection.current = '';
      lastDetectionSeenAt.current = 0;
      return;
    }
    if (bestDetection) lastDetectionSeenAt.current = Date.now();
    const detectionKey = bestDetection ? bestDetection.class + ':' + bestDetectionPosition : '';
    const announceWhenReady = () => {
      const now = Date.now();
      if (!detectionKey) {
        if (now - lastDetectionSeenAt.current > 2500) lastAnnouncedDetection.current = '';
        return;
      }
      if (!speechEnabled || busy || !hasMeasuredDistance || !combinedDetectionMessage) return;
      if (lastAnnouncedDetection.current === detectionKey) return;
      // Native Android TTS is not reflected by window.speechSynthesis.speaking.
      // Do not use that browser-only flag to suppress announcements in the APK.
      lastAnnouncedDetection.current = detectionKey;
      setAnswer(combinedDetectionMessage);
      speak(combinedDetectionMessage);
    };
    announceWhenReady();
    const retry = window.setInterval(announceWhenReady, 300);
    return () => window.clearInterval(retry);
  }, [bestDetection, bestDetectionPosition, camera.active, busy, speechEnabled, combinedDetectionMessage, hasMeasuredDistance, distanceSensors.reading]);

  useEffect(() => {if (!focus) return; const escape = (event: KeyboardEvent) => {if (event.key === 'Escape') setFocus(false);}; window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape);}, [focus]);
  return (
    <VisionShell>
      <div className={focus ? 'guidance-focus' : 'dashboard'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
        <span className="eyebrow">SEE BEYOND THE SCREEN</span>
        <h1 className="page-heading">Live guidance.</h1>
        </div><Button variant="outline" data-voice-control="full-camera-view" aria-pressed={focus} onClick={() => setFocus(!focus)}>{focus ? <Minimize/> : <Maximize/>}{focus ? 'Exit camera view' : 'Full camera view'}</Button></div>
        <p className="safety-note">Not a navigation or emergency safety system. Camera detections are paired with the nearest left, centre or right ultrasonic sensor zone; the sensor measures the nearest reflecting surface in its beam, so the distance-to-object match is approximate.</p>
        <div className="camera-stage">
          <video ref={camera.video} autoPlay muted playsInline aria-label="Live camera" className={camera.active ? "camera-preview camera-preview-active" : "camera-preview"}/>
          {!camera.active && (photo ? <img src={photo} alt="Selected image for analysis" className="h-full w-full object-contain"/> : <div className="camera-placeholder"><Camera/><p>Camera off</p></div>)}
        </div>
        <div className="camera-tools">
          <Button data-voice-control="camera" aria-pressed={camera.active} variant={camera.active ? 'outline' : 'glow'} disabled={camera.starting} onClick={() => camera.active ? camera.stop() : void camera.start()}>{camera.active ? <CameraOff/> : <Camera/>}{camera.starting ? 'Opening camera…' : camera.active ? 'Stop camera' : 'Start camera'}</Button>
          {camera.active && <Button variant="outline" data-voice-control="refocus" onClick={() => void camera.refocus()}><Focus/>Refocus</Button>}
          <Button variant="outline" asChild><label className="cursor-pointer"><ImagePlus/>Choose photo<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose photo" onChange={async e => {const file = e.target.files?.[0];if (!file) return;try {const image = await imageFromFile(file);camera.stop();setPhoto(image);setAnswer('');setAnswer('Photo selected. Use Read text for on-device OCR, or start the camera for live dual-model object detection.');}catch(err) {setAnswer(err instanceof Error ? err.message : 'Could not open photo.');}e.target.value = '';}}/></label></Button>
          <Button variant="outline" disabled={busy || (!camera.active && !photo)} onClick={() => void analyze(true)}><BookOpen/>Read text</Button>
          <Button variant="outline" onClick={voice.toggle}>{voice.listening ? <MicOff/> : <Mic/>}{voice.listening ? 'Stop listening' : 'Voice questions'}</Button>
        </div>
        {camera.active && <section className="flashlight-panel" aria-label="Camera flashlight controls">
          <div className="flashlight-panel-copy"><div className="flashlight-panel-icon"><Flashlight aria-hidden="true"/></div><div><h2>Camera flashlight</h2><p>{camera.torchAvailable ? 'Turn on the phone camera light to brighten the live view.' : 'Flashlight control is not supported by this camera.'}</p></div></div>
          <Button className="flashlight-toggle" variant={camera.torchOn ? 'glow' : 'outline'} data-voice-control="flashlight" aria-pressed={camera.torchOn} disabled={!camera.torchAvailable} onClick={() => void camera.toggleTorch()}><Flashlight/>{camera.torchOn ? 'Turn flashlight off' : camera.torchAvailable ? 'Turn flashlight on' : 'Flashlight unavailable'}</Button>
        </section>}
        <p role="status" className="safety-note">{camera.error || camera.torchError || (voice.listening ? `Listening for VISION AI ACTIVATE followed by your question. ${voice.status}` : voice.status)}</p>
        {camera.active && <><p role="status" className="safety-note">{camera.detectionStatus}{camera.focusStatus ? ` · ${camera.focusStatus}` : ''}</p><div className="flex flex-wrap gap-3 mt-3">{shortDetections.items.map(d => <span key={`${d.label}-${d.position}`} className="border border-border rounded-md px-3 py-2 text-sm">{d.count > 1 ? `${d.count} ${d.label}s` : d.label} · {d.position}</span>)}</div></>}
        <section className="utility-band" aria-live="polite"><div><strong>Object distance · three ultrasonic sensors</strong><p>{distanceSensors.connected ? distanceSensors.status : 'Connect Arduino to pair object detections with measured distances.'}</p><p>Left: {distanceSensors.reading?.left == null ? 'No reading' : `${distanceSensors.reading.left} cm`} · Centre: {distanceSensors.reading?.center == null ? 'No reading' : `${distanceSensors.reading.center} cm`} · Right: {distanceSensors.reading?.right == null ? 'No reading' : `${distanceSensors.reading.right} cm`}</p></div></section>
        <p className="safety-note">Live object detection and spoken object summaries run on-device without online image-analysis credits. Read Text uses local OCR. Start the camera to use both object detectors together; a selected photo can be used for text reading.</p>
        {busy && <p role="status" className="safety-note">Reading the image…</p>}
        {answer && <div className="result-band" aria-live="polite"><p>{answer}</p><Button variant="ghost" onClick={() => speak(answer)}><Volume2/>Read aloud</Button></div>}
        <p className="safety-note">Movement automatically triggers a short spoken announcement of the highest-confidence detected object. Detailed model diagnostics remain visual and are not read aloud. When movement is detected while the camera is active, up to twelve saved object reference photos are automatically compared with the live camera frame using an on-device visual similarity model; after its model is downloaded, comparisons run locally without paid AI credits. Matches are possible similarities, not confirmed identities. No manual check button is needed. Matches are suggestions, not guarantees. People are detected and described, not identified by name.</p>
      </div>
    </VisionShell>
  );
}

