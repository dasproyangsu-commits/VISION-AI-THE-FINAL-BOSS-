import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Camera, CameraOff, ScanLine, BookOpen, Volume2, Mic, MicOff, Maximize, Minimize, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { VisionShell } from '@/components/vision-shell';
import { useAuth } from '@/components/auth-provider';
import { useCamera } from '@/hooks/use-camera';
import { usePersonal } from '@/hooks/use-personal';
import { useSpeech } from '@/hooks/use-speech';
import { askVisionAid } from '@/lib/personal.functions';
import { captureFrame, imageFromFile, objectPosition } from '@/lib/camera';
import { isWakeWord, pageMeta, speak } from '@/lib/visionaid';

export const Route = createFileRoute('/guidance')({
  head: () => pageMeta('Live guidance', 'Camera guidance, text reading, and on-demand scene descriptions.'),
  component: Guidance,
});

function Guidance() {
  const {user} = useAuth();
  const personal = usePersonal();
  const camera = useCamera();
  const ask = useServerFn(askVisionAid);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [focus, setFocus] = useState(false);
  const [question, setQuestion] = useState('Describe the objects, their colors, shapes and positions. Mention visible warning signs and uncertainty.');
  const [photo, setPhoto] = useState('');
  const lastSpoken = useRef('');
  const lastTime = useRef(0);
  const speechEnabled = personal.data?.profile.spoken_feedback ?? true;
  async function analyze(readText = false, request = question) {
    if (!user || busy) return;
    setBusy(true); setAnswer('');
    try {
      const image = camera.active && camera.video.current ? captureFrame(camera.video.current) : photo;
      if (!image) throw new Error('Start the camera or choose a photo first.');
      const result = await ask({data: {question: request, image, readText}});
      setAnswer(result.answer); if (speechEnabled) speak(result.answer);
    } catch (e) {setAnswer(e instanceof Error && /camera|photo|Wait/.test(e.message) ? e.message : 'The image could not be analyzed. Please try again.');}
    finally {setBusy(false);}
  }
  const speech = useSpeech(text => {
    if (!isWakeWord(text) || busy) return;
    const request = text.replace(/vision\s+ai\s+activate[,.!?]?/i, '').trim();
    if (!request) {speak('Vision AI activated. Say the wake word followed by your question.'); return;}
    setQuestion(request); void analyze(/read.*text|read.*words/i.test(request), request);
  });
  useEffect(() => {
    if (!speechEnabled || busy || !camera.active || !camera.detections.length) return;
    const names = camera.detections.map(d => `${d.class} ${objectPosition(d.bbox[0], d.bbox[2], camera.video.current?.videoWidth ?? 1)}`).join(', ');
    if (names !== lastSpoken.current && Date.now() - lastTime.current > 7000 && !window.speechSynthesis?.speaking) {
      lastSpoken.current = names; lastTime.current = Date.now(); speak(`Visible in the image: ${names}.`);
    }
  }, [camera.detections, camera.active, busy, speechEnabled]);
  useEffect(() => {if (!focus) return; const escape = (event: KeyboardEvent) => {if (event.key === 'Escape') setFocus(false);}; window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape);}, [focus]);
  return (
    <VisionShell>
      <div className={focus ? 'guidance-focus' : 'dashboard'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
        <span className="eyebrow">SEE BEYOND THE SCREEN</span>
        <h1 className="page-heading">Live guidance.</h1>
        </div><Button variant="outline" onClick={() => setFocus(!focus)}>{focus ? <Minimize/> : <Maximize/>}{focus ? 'Exit camera view' : 'Full camera view'}</Button></div>
        <p className="safety-note">Not a navigation or emergency safety system. Detection can miss objects. Distances, motion and toxicity cannot be determined from this camera.</p>
        <div className="camera-stage">
          <video ref={camera.video} autoPlay muted playsInline aria-label="Live camera" hidden={!camera.active}/>
          {!camera.active && (photo ? <img src={photo} alt="Selected image for analysis" className="h-full w-full object-contain"/> : <div className="camera-placeholder"><Camera/><p>Camera off</p></div>)}
        </div>
        <div className="camera-tools">
          <Button variant={camera.active ? 'outline' : 'glow'} disabled={camera.starting} onClick={() => camera.active ? camera.stop() : void camera.start()}>{camera.active ? <CameraOff/> : <Camera/>}{camera.starting ? 'Opening camera…' : camera.active ? 'Stop camera' : 'Start camera'}</Button>
          <Button variant="outline" asChild><label className="cursor-pointer"><ImagePlus/>Choose photo<input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose photo" onChange={async e => {const file = e.target.files?.[0];if (!file) return;try {const image = await imageFromFile(file);camera.stop();setPhoto(image);setAnswer('');}catch(err) {setAnswer(err instanceof Error ? err.message : 'Could not open photo.');}e.target.value = '';}}/></label></Button>
          <Button variant="outline" disabled={!user || busy || (!camera.active && !photo)} onClick={() => void analyze()}><ScanLine/>{busy ? 'Analyzing…' : 'Describe scene'}</Button>
          <Button variant="outline" disabled={!user || busy || (!camera.active && !photo)} onClick={() => void analyze(true)}><BookOpen/>Read text</Button>
          <Button variant="outline" disabled={!user} onClick={() => speech.listening ? speech.stop() : speech.start(true)}>{speech.listening ? <MicOff/> : <Mic/>}{speech.listening ? 'Stop listening' : 'Voice questions'}</Button>
        </div>
        <p role="status" className="safety-note">{camera.error || speech.error || (speech.listening ? 'Listening for VISION AI ACTIVATE followed by your question.' : '')}</p>
        {camera.active && <><label className="mt-5 flex items-center gap-3 text-sm"><Switch checked={camera.detecting} onCheckedChange={camera.setDetecting}/>Local object detection</label><p role="status" className="safety-note">{camera.detecting ? camera.detectionStatus : 'Object detection paused'}</p><div className="flex flex-wrap gap-3 mt-3">{camera.detections.map((d, i) => <span key={`${d.class}-${i}`} className="border border-border rounded-md px-3 py-2 text-sm">{d.class} · {objectPosition(d.bbox[0], d.bbox[2], camera.video.current?.videoWidth ?? 1)} · {Math.round(d.score * 100)}%</span>)}</div></>}
        {!user && <p className="safety-note"><Link to="/auth" className="text-gold underline">Sign in</Link> for AI scene descriptions, text reading and voice questions. Local detection works without an account.</p>}
        {user && <form className="form-stack mt-6 max-w-2xl" onSubmit={e => {e.preventDefault();void analyze();}}><label className="field">Question about this image<input value={question} maxLength={2000} required onChange={e => setQuestion(e.target.value)}/></label><Button className="w-fit h-12" variant="outline" disabled={busy || (!camera.active && !photo)}>Ask about image</Button></form>}
        {busy && <p role="status" className="safety-note">Reading the image…</p>}
        {answer && <div className="result-band" aria-live="polite"><p>{answer}</p><Button variant="ghost" onClick={() => speak(answer)}><Volume2/>Read aloud</Button></div>}
        <p className="safety-note">Live detection runs on this device. Images are sent to AI only when you request analysis. Voice recognition may use your browser’s speech service. Face identification and automatic saved-object matching are not available.</p>
      </div>
    </VisionShell>
  );
}