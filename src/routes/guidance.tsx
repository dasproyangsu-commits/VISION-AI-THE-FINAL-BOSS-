import { createFileRoute, Link } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Camera, CameraOff, BookOpen, Volume2, Mic, MicOff, Maximize, Minimize, ImagePlus, Focus, UsersRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { VisionShell } from '@/components/vision-shell';
import { useAuth } from '@/components/auth-provider';
import { useCamera } from '@/hooks/use-camera';
import { usePersonal } from '@/hooks/use-personal';
import { useVoiceAssistant } from '@/components/voice-assistant-provider';
import { askVisionAid } from '@/lib/personal.functions';
import { captureFrame, formatShortDetections, imageFromFile } from '@/lib/camera';
import { identifyFamiliarFaces } from '@/lib/face-recognition';
import { createKnownObjectComparisonImage, selectKnownObjectReferences } from '@/lib/known-object-matching';
import { normalizeKnownItemKind, pageMeta, speak } from '@/lib/visionaid';

const AUTO_DESCRIPTION_COOLDOWN_MS = 9000;
const SHORT_SCENE_PROMPT = 'Briefly describe the visible scene in one or two short sentences. Check specifically for stairs or steps, changes in floor level, doorways, and open or closed doors, as well as the main objects and any clear warning sign. Mention only features that are visibly supported; say when the view is unclear. Do not infer a safe path.';

export const Route = createFileRoute('/guidance')({
  head: () => pageMeta('Live guidance', 'Movement-activated live object detection, short spoken descriptions, and text reading.'),
  component: Guidance,
});

function Guidance() {
  const {user} = useAuth();
  const personal = usePersonal();
  const camera = useCamera();
  const ask = useServerFn(askVisionAid);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState<'analyzing' | 'matching' | null>(null);
  const [focus, setFocus] = useState(false);
  const [question, setQuestion] = useState(SHORT_SCENE_PROMPT);
  const [photo, setPhoto] = useState('');
  const lastSpoken = useRef('');
  const lastTime = useRef(0);
  const lastAutoDescribe = useRef(0);
  const detectionsRef = useRef(camera.detections);
  const busyRef = useRef(busy);
  const faceMatchRunning = useRef(false);
  const lastFaceMatch = useRef('');
  const objectMatchRunning = useRef(false);
  const lastObjectMatchAt = useRef(0);
  const lastObjectMatch = useRef('');
  detectionsRef.current = camera.detections;
  busyRef.current = busy;
  const speechEnabled = personal.data?.profile.spoken_feedback ?? true;
  const shortDetections = useMemo(
    () => formatShortDetections(camera.detections, camera.video.current?.videoWidth ?? 1),
    [camera.detections, camera.video],
  );
  const knownObjects = useMemo(
    () => selectKnownObjectReferences(personal.data?.items ?? []),
    [personal.data?.items],
  );
  const people = useMemo(
    () => (personal.data?.items ?? []).filter(item => normalizeKnownItemKind(item.kind) === 'person' && item.imageUrl),
    [personal.data?.items],
  );

  const analyze = useCallback(async (readText = false, request = question, short = false, imageOverride?: string) => {
    if (!user || busy) return;
    setBusy(true); setOperation('analyzing'); setAnswer('');
    try {
      const image = imageOverride ?? (camera.active && camera.video.current ? captureFrame(camera.video.current) : photo);
      if (!image) throw new Error('Start the camera or choose a photo first.');
      const result = await ask({data: {question: request, image, readText, short}});
      setAnswer(result.answer); if (speechEnabled) speak(result.answer);
    } catch (e) {setAnswer(e instanceof Error && /camera|photo|Wait/.test(e.message) ? e.message : 'The image could not be analyzed. Please try again.');}
    finally {setBusy(false); setOperation(null);}
  }, [ask, busy, camera.active, camera.video, photo, question, speechEnabled, user]);

  const compareKnownObjects = useCallback(async () => {
    const video = camera.video.current;
    if (!user || !camera.active || !video || !knownObjects.length || objectMatchRunning.current) return;
    objectMatchRunning.current = true;
    try {
      const comparison = await createKnownObjectComparisonImage(video, knownObjects);
      const result = await ask({
        data: {
          question: 'Compare the live camera on the LEFT with the saved object reference photos on the RIGHT. References: ' + comparison.labels.join('; ') + '. Decide whether any visible object is plausibly the same physical item as a saved reference, not merely the same category. Only report a possible match when distinctive visible details support it. If the view, angle, lighting, or evidence is insufficient, say no confident match. Do not identify people. Keep the answer under 35 words and say this is only a possible match.',
          image: comparison.image, readText: false, short: true, webSearch: false,
        },
      });
      if (!result.answer.toLowerCase().includes('no confident match') && !result.answer.toLowerCase().includes('no saved object') && result.answer !== lastObjectMatch.current) {
        lastObjectMatch.current = result.answer;
        setAnswer(result.answer);
        if (speechEnabled) speak(result.answer);
      }
    } catch {
      // A temporary comparison failure must not interrupt ordinary live guidance.
    } finally { objectMatchRunning.current = false; }
  }, [ask, camera.active, camera.video, knownObjects, speechEnabled, user]);
  const identifyFaces = useCallback(async () => {
    if (!user || busy || !people.length) return;
    setBusy(true); setOperation('matching'); setAnswer('');
    try {
      const source = camera.active && camera.video.current ? camera.video.current : photo;
      if (!source) throw new Error('Start the camera or choose a photo first.');
      const result = await identifyFamiliarFaces(source, people);
      setAnswer(result);
      if (speechEnabled) speak(result);
    } catch {
      const message = 'On-device face matching could not start. Check your connection and try again.';
      setAnswer(message);
      if (speechEnabled) speak(message);
    } finally {setBusy(false); setOperation(null);}
  }, [busy, camera.active, camera.video, people, photo, speechEnabled, user]);

  const voice = useVoiceAssistant();
  useEffect(() => {
    const handleQuestion = (event: Event) => {
      const request = (event as CustomEvent<string>).detail?.trim();
      if (!request || busy) return;
      setQuestion(request);
      void analyze(/read.*text|read.*words/i.test(request), request, true);
    };
    window.addEventListener('visionaid:voice-question', handleQuestion);
    return () => window.removeEventListener('visionaid:voice-question', handleQuestion);
  }, [analyze, busy]);

  useEffect(() => {
    if (!user || !camera.active || !camera.movementDetected || camera.movementCount === 0 || busy) return;
    const now = Date.now();
    if (now - lastAutoDescribe.current < AUTO_DESCRIPTION_COOLDOWN_MS) return;
    lastAutoDescribe.current = now;
    void analyze(false, SHORT_SCENE_PROMPT, true);
  }, [analyze, busy, camera.active, camera.movementCount, camera.movementDetected, user]);

  useEffect(() => {
    if (!user || !camera.active || !knownObjects.length) return;
    const timer = window.setInterval(() => {
      const visibleObject = detectionsRef.current.some(detection => detection.class !== 'person' && detection.score >= 0.55);
      const video = camera.video.current;
      if (!visibleObject || !video || video.readyState < 2 || busyRef.current || objectMatchRunning.current) return;
      if (Date.now() - lastObjectMatchAt.current < 12000) return;
      lastObjectMatchAt.current = Date.now();
      void compareKnownObjects();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [user, camera.active, camera.video, knownObjects, compareKnownObjects]);
  useEffect(() => {
    if (!user || !camera.active || !people.length) return;
    const timer = window.setInterval(() => {
      const visiblePerson = detectionsRef.current.some(detection => detection.class === 'person' && detection.score >= 0.4);
      const video = camera.video.current;
      if (!visiblePerson || !video || video.readyState < 2 || busyRef.current || faceMatchRunning.current) return;
      faceMatchRunning.current = true;
      void identifyFamiliarFaces(video, people).then(result => {
        if (!result.startsWith('Possible match:') || result === lastFaceMatch.current) return;
        lastFaceMatch.current = result;
        setAnswer(result);
        if (speechEnabled) speak(result);
      }).catch(() => undefined).finally(() => {faceMatchRunning.current = false;});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [user, camera.active, camera.video, people, speechEnabled]);

  useEffect(() => {
    if (!camera.active) { lastAutoDescribe.current = 0; lastSpoken.current = ''; }
  }, [camera.active]);

  useEffect(() => {
    if (!speechEnabled || busy || !camera.active || !shortDetections.spoken) return;
    if (shortDetections.spoken !== lastSpoken.current && Date.now() - lastTime.current > 7000 && !window.speechSynthesis?.speaking) {
      lastSpoken.current = shortDetections.spoken; lastTime.current = Date.now(); speak(`${shortDetections.spoken}.`);
    }
  }, [shortDetections.spoken, camera.active, busy, speechEnabled]);

  useEffect(() => {if (!focus) return; const escape = (event: KeyboardEvent) => {if (event.key === 'Escape') setFocus(false);}; window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape);}, [focus]);
  return (
    <VisionShell>
      <div className={focus ? 'guidance-focus' : 'dashboard'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
        <span className="eyebrow">SEE BEYOND THE SCREEN</span>
        <h1 className="page-heading">Live guidance.</h1>
        </div><Button variant="outline" data-voice-control="full-camera-view" aria-pressed={focus} onClick={() => setFocus(!focus)}>{focus ? <Minimize/> : <Maximize/>}{focus ? 'Exit camera view' : 'Full camera view'}</Button></div>
        <p className="safety-note">Not a navigation or emergency safety system. Detection can miss objects. Distances, motion and toxicity cannot be determined from this camera.</p>
        <div className="camera-stage">
          <video ref={camera.video} autoPlay muted playsInline aria-label="Live camera" hidden={!camera.active}/>
          {!camera.active && (photo ? <img src={photo} alt="Selected image for analysis" className="h-full w-full object-contain"/> : <div className="camera-placeholder"><Camera/><p>Camera off</p></div>)}
        </div>
        <div className="camera-tools">
          <Button data-voice-control="camera" aria-pressed={camera.active} variant={camera.active ? 'outline' : 'glow'} disabled={camera.starting} onClick={() => camera.active ? camera.stop() : void camera.start()}>{camera.active ? <CameraOff/> : <Camera/>}{camera.starting ? 'Opening camera…' : camera.active ? 'Stop camera' : 'Start camera'}</Button>
          {camera.active && <Button variant="outline" data-voice-control="refocus" onClick={() => void camera.refocus()}><Focus/>Refocus</Button>}
          <Button variant="outline" asChild><label className="cursor-pointer"><ImagePlus/>Choose photo<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose photo" onChange={async e => {const file = e.target.files?.[0];if (!file) return;try {const image = await imageFromFile(file);camera.stop();setPhoto(image);setAnswer('');if (user) void analyze(false, SHORT_SCENE_PROMPT, true, image);}catch(err) {setAnswer(err instanceof Error ? err.message : 'Could not open photo.');}e.target.value = '';}}/></label></Button>
          <Button variant="outline" disabled={!user || busy || (!camera.active && !photo)} onClick={() => void analyze(true)}><BookOpen/>Read text</Button>
          {user && people.length > 0 && <Button variant="outline" data-voice-control="identify-familiar-faces" disabled={busy || (!camera.active && !photo)} onClick={() => void identifyFaces()}><UsersRound/>Identify familiar faces</Button>}
          <Button variant="outline" onClick={voice.toggle}>{voice.listening ? <MicOff/> : <Mic/>}{voice.listening ? 'Stop listening' : 'Voice questions'}</Button>
        </div>
        <p role="status" className="safety-note">{camera.error || (voice.listening ? `Listening for VISION AI ACTIVATE followed by your question. ${voice.status}` : voice.status)}</p>
        {camera.active && <><p role="status" className="safety-note">{camera.detectionStatus}{camera.focusStatus ? ` · ${camera.focusStatus}` : ''}</p><div className="flex flex-wrap gap-3 mt-3">{shortDetections.items.map(d => <span key={`${d.label}-${d.position}`} className="border border-border rounded-md px-3 py-2 text-sm">{d.count > 1 ? `${d.count} ${d.label}s` : d.label} · {d.position}</span>)}</div></>}
        {!user && <p className="safety-note"><Link to="/auth" className="text-gold underline">Sign in</Link> for automatic short AI descriptions, text reading and voice questions. Movement-activated local detection works without an account.</p>}
        {user && <form className="form-stack mt-6 max-w-2xl" onSubmit={e => {e.preventDefault();void analyze(false, question, true);}}><label className="field">Question about this image<input value={question} maxLength={2000} required onChange={e => setQuestion(e.target.value)}/></label><Button className="w-fit h-12" variant="outline" disabled={busy || (!camera.active && !photo)}>Ask about image</Button></form>}
        {busy && <p role="status" className="safety-note">{operation === 'matching' ? 'Loading the on-device face model and checking saved people…' : 'Reading the image…'}</p>}
        {answer && <div className="result-band" aria-live="polite"><p>{answer}</p><Button variant="ghost" onClick={() => speak(answer)}><Volume2/>Read aloud</Button></div>}
        <p className="safety-note">Movement automatically starts on-device detection and short AI descriptions. When a saved object is visible, its reference photo and a live camera frame are combined and sent to the signed-in vision service for comparison; this uses internet data. Matches are suggestions, not guarantees. People are detected but are not identified by name.</p>
      </div>
    </VisionShell>
  );
}

