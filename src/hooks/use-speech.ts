import { useEffect, useRef, useState } from 'react';
interface SpeechResult {isFinal: boolean; 0: {transcript: string};}
interface SpeechEvent {resultIndex: number; results: {length: number; [index: number]: SpeechResult};}
interface Recognition {continuous: boolean; interimResults: boolean; lang: string; onresult: ((event: SpeechEvent) => void) | null; onerror: ((event: {error: string}) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void;}
type SpeechWindow = Window & {SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition};
export function useSpeech(onTranscript: (text: string) => void) {
 const [listening, setListening] = useState(false); const [error, setError] = useState('');
 const recognition = useRef<Recognition | null>(null); const callback = useRef(onTranscript); callback.current = onTranscript;
 useEffect(() => () => recognition.current?.stop(), []);
 function start(continuous = false) {
  setError('');
  const Constructor = (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
  if (!Constructor) {setError('Voice recognition is not supported in this browser. You can type your question instead.');return;}
  recognition.current?.stop();
  const r = new Constructor(); recognition.current = r; r.continuous = continuous; r.interimResults = false; r.lang = 'en-US';
  r.onresult = event => {for (let i = event.resultIndex; i < event.results.length; i++) {const result = event.results[i];if (result?.isFinal) callback.current(result[0].transcript);}};
  r.onerror = event => {setError(event.error === 'not-allowed' ? 'Microphone access was denied. Allow access in browser settings.' : 'Voice recognition stopped. Try again or type your question.');setListening(false);};
  r.onend = () => setListening(false);
  try {r.start();setListening(true);} catch {setError('The microphone could not start. Try again.');}
 }
 function stop() {recognition.current?.stop();setListening(false);}
 return {listening, error, start, stop};
}