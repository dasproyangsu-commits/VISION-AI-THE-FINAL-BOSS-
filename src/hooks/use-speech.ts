import { useEffect, useRef, useState } from 'react';
interface SpeechResult {isFinal: boolean; 0: {transcript: string};}
interface SpeechEvent {resultIndex: number; results: {length: number; [index: number]: SpeechResult};}
interface Recognition {continuous: boolean; interimResults: boolean; lang: string; onresult: ((event: SpeechEvent) => void) | null; onerror: ((event: {error: string}) => void) | null; onend: (() => void) | null; start: (audioTrack?: MediaStreamTrack) => void; stop: () => void;}
type SpeechWindow = Window & {SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition};
export function useSpeech(onTranscript: (text: string) => void) {
 const [listening, setListening] = useState(false); const [error, setError] = useState(''); const [inputLabel, setInputLabel] = useState('');
 const recognition = useRef<Recognition | null>(null); const callback = useRef(onTranscript); callback.current = onTranscript;
 const shouldListen = useRef(false); const continuousMode = useRef(false); const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null); const recoveryCount = useRef(0);
 const microphoneStream = useRef<MediaStream | null>(null);
 function releaseMicrophone() {microphoneStream.current?.getTracks().forEach(track => track.stop());microphoneStream.current = null;}
 useEffect(() => () => {shouldListen.current = false; if (restartTimer.current) clearTimeout(restartTimer.current); recognition.current?.stop();releaseMicrophone();}, []);

 async function getPreferredMicrophone() {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  const constraints: MediaTrackConstraints = {echoCancellation: true, noiseSuppression: true, autoGainControl: true};
  const initial = await navigator.mediaDevices.getUserMedia({audio: constraints});
  try {
   const devices = await navigator.mediaDevices.enumerateDevices();
   const builtIn = devices.find(device => device.kind === 'audioinput' && device.deviceId !== 'default' && /built.?in|internal|phone|primary mic/i.test(device.label));
   if (!builtIn) return {stream: initial, label: initial.getAudioTracks()[0]?.label || 'default microphone'};
   const currentId = initial.getAudioTracks()[0]?.getSettings().deviceId;
   if (currentId === builtIn.deviceId) return {stream: initial, label: builtIn.label || 'phone microphone'};
   initial.getTracks().forEach(track => track.stop());
   const stream = await navigator.mediaDevices.getUserMedia({audio: {...constraints, deviceId: {exact: builtIn.deviceId}}});
   return {stream, label: builtIn.label || 'phone microphone'};
  } catch {return {stream: initial, label: initial.getAudioTracks()[0]?.label || 'default microphone'};}
 }

 function createRecognition(Constructor: NonNullable<SpeechWindow['SpeechRecognition']>) {
  const r = new Constructor(); recognition.current = r; r.continuous = continuousMode.current; r.interimResults = false; r.lang = 'en-US';
  r.onresult = event => {recoveryCount.current = 0;for (let i = event.resultIndex; i < event.results.length; i++) {const result = event.results[i];if (result?.isFinal) callback.current(result[0].transcript);}};
  r.onerror = event => {
   if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {shouldListen.current = false;releaseMicrophone();setError('Microphone access was denied. Allow access in browser settings.');setListening(false);return;}
   if (event.error === 'audio-capture') {shouldListen.current = false;releaseMicrophone();setError('No microphone was found. Check your microphone and try again.');setListening(false);return;}
   if (event.error === 'network' || event.error === 'no-speech' || event.error === 'aborted') {
    setError(event.error === 'network' ? 'Speech service interrupted. Reconnecting…' : 'Listening again…');
    return;
   }
   shouldListen.current = false;setError('Voice recognition stopped. Try again or type your question.');setListening(false);
  };
  r.onend = () => {
   if (shouldListen.current && continuousMode.current) {
    if (recoveryCount.current >= 6) {shouldListen.current = false;setListening(false);setError('Voice recognition keeps disconnecting. Check your connection and start it again.');return;}
    recoveryCount.current += 1;
    if (restartTimer.current) clearTimeout(restartTimer.current);
    restartTimer.current = setTimeout(() => {
     if (!shouldListen.current) return;
     try {createRecognition(Constructor);const track = microphoneStream.current?.getAudioTracks()[0];if (track) recognition.current?.start(track); else recognition.current?.start();setListening(true);} catch {setError('The microphone could not restart. Tap Voice assistant to try again.');setListening(false);}
    }, Math.min(250 * 2 ** (recoveryCount.current - 1), 3000));
   } else {setListening(false);releaseMicrophone();}
  };
  return r;
 }
 async function start(continuous = false) {
  setError('');
  const Constructor = (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
  if (!Constructor) {setError('Voice recognition is not supported in this browser. You can type your question instead.');return;}
  if (restartTimer.current) clearTimeout(restartTimer.current);
  shouldListen.current = false;
  recognition.current?.stop();
  releaseMicrophone();
  continuousMode.current = continuous; recoveryCount.current = 0; shouldListen.current = true;
  setListening(true);
  let selected: Awaited<ReturnType<typeof getPreferredMicrophone>> = null;
  try {selected = await getPreferredMicrophone();} catch { /* Let browser speech recognition request its own default microphone. */ }
  if (!shouldListen.current) {selected?.stream.getTracks().forEach(track => track.stop());return;}
  microphoneStream.current = selected?.stream ?? null;
  setInputLabel(selected?.label ?? 'browser microphone');
  const r = createRecognition(Constructor);
  try {
   const track = selected?.stream.getAudioTracks()[0];
   if (track) r.start(track); else r.start();
  } catch {
   try {r.start();} catch {shouldListen.current = false;releaseMicrophone();setListening(false);setError('The microphone could not start. Try again.');}
  }
 }
 function stop() {shouldListen.current = false;if (restartTimer.current) clearTimeout(restartTimer.current);recognition.current?.stop();releaseMicrophone();setListening(false);}
 return {listening, error, inputLabel, start, stop};
}

