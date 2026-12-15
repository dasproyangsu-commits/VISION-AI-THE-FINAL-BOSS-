import { useEffect, useRef, useState } from 'react';
interface SpeechResult {isFinal: boolean; 0: {transcript: string};}
interface SpeechEvent {resultIndex: number; results: {length: number; [index: number]: SpeechResult};}
interface Recognition {continuous: boolean; interimResults: boolean; lang: string; onresult: ((event: SpeechEvent) => void) | null; onerror: ((event: {error: string}) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void;}
type SpeechWindow = Window & {SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition};
export function useSpeech(onTranscript: (text: string) => void) {
 const [listening, setListening] = useState(false); const [error, setError] = useState('');
 const recognition = useRef<Recognition | null>(null); const callback = useRef(onTranscript); callback.current = onTranscript;
 const shouldListen = useRef(false); const continuousMode = useRef(false); const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null); const recoveryCount = useRef(0);
 useEffect(() => () => {shouldListen.current = false; if (restartTimer.current) clearTimeout(restartTimer.current); recognition.current?.stop();}, []);

 function createRecognition(Constructor: NonNullable<SpeechWindow['SpeechRecognition']>) {
  const r = new Constructor(); recognition.current = r; r.continuous = continuousMode.current; r.interimResults = false; r.lang = 'en-US';
  r.onresult = event => {recoveryCount.current = 0;for (let i = event.resultIndex; i < event.results.length; i++) {const result = event.results[i];if (result?.isFinal) callback.current(result[0].transcript);}};
  r.onerror = event => {
   if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {shouldListen.current = false;setError('Microphone access was denied. Allow access in browser settings.');setListening(false);return;}
   if (event.error === 'audio-capture') {shouldListen.current = false;setError('No microphone was found. Check your microphone and try again.');setListening(false);return;}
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
     try {createRecognition(Constructor);recognition.current?.start();setListening(true);} catch {setError('The microphone could not restart. Tap Voice assistant to try again.');setListening(false);}
    }, Math.min(250 * 2 ** (recoveryCount.current - 1), 3000));
   } else setListening(false);
  };
  return r;
 }
 function start(continuous = false) {
  setError('');
  const Constructor = (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
  if (!Constructor) {setError('Voice recognition is not supported in this browser. You can type your question instead.');return;}
  if (restartTimer.current) clearTimeout(restartTimer.current);
  shouldListen.current = false;
  recognition.current?.stop();
  continuousMode.current = continuous; recoveryCount.current = 0; shouldListen.current = true;
  const r = createRecognition(Constructor);
  try {r.start();setListening(true);} catch {shouldListen.current = false;setListening(false);setError('The microphone could not start. Try again.');}
 }
 function stop() {shouldListen.current = false;if (restartTimer.current) clearTimeout(restartTimer.current);recognition.current?.stop();setListening(false);}
 return {listening, error, start, stop};
}

