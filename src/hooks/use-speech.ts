import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { useEffect, useRef, useState } from 'react';
import { NativeVoiceRecognition } from '@/lib/native-speech';

interface SpeechResult { isFinal: boolean; 0: { transcript: string }; }
interface SpeechEvent { resultIndex: number; results: { length: number; [index: number]: SpeechResult }; }
interface Recognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export function useSpeech(onTranscript: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const [inputLabel, setInputLabel] = useState('');
  const recognition = useRef<Recognition | null>(null);
  const callback = useRef(onTranscript);
  callback.current = onTranscript;
  const shouldListen = useRef(false);
  const continuousMode = useRef(false);
  const restartTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoveryCount = useRef(0);
  const nativeListeners = useRef<PluginListenerHandle[]>([]);
  const nativeActive = useRef(false);

  function clearRestart() {
    if (restartTimer.current) clearTimeout(restartTimer.current);
    restartTimer.current = null;
  }

  async function removeNativeListeners() {
    const listeners = nativeListeners.current.splice(0);
    await Promise.all(listeners.map(listener => listener.remove().catch(() => undefined)));
  }

  useEffect(() => () => {
    shouldListen.current = false;
    clearRestart();
    recognition.current?.stop();
    if (nativeActive.current) void NativeVoiceRecognition.stopListening().catch(() => undefined);
    void removeNativeListeners();
  }, []);

  function createRecognition(Constructor: NonNullable<SpeechWindow['SpeechRecognition']>) {
    const instance = new Constructor();
    recognition.current = instance;
    instance.continuous = continuousMode.current;
    instance.interimResults = false;
    instance.lang = 'en-US';
    instance.onresult = event => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result?.isFinal && result[0]?.transcript.trim()) {
          recoveryCount.current = 0;
          callback.current(result[0].transcript);
        }
      }
    };
    instance.onerror = event => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        shouldListen.current = false;
        setListening(false);
        setError('Microphone access was denied. Allow microphone access, then start voice assistance again.');
        return;
      }
      if (event.error === 'audio-capture') {
        shouldListen.current = false;
        setListening(false);
        setError('No microphone input is available. Check the phone or headset microphone.');
        return;
      }
      if (event.error === 'network' || event.error === 'no-speech' || event.error === 'aborted') {
        setError(event.error === 'network' ? 'Speech service interrupted. Reconnecting…' : 'Listening again…');
        return;
      }
      setError('Voice recognition was interrupted. Reconnecting…');
    };
    instance.onend = () => {
      if (!shouldListen.current || !continuousMode.current) {
        setListening(false);
        return;
      }
      clearRestart();
      recoveryCount.current = Math.min(recoveryCount.current + 1, 5);
      const delay = Math.min(250 * 2 ** (recoveryCount.current - 1), 3000);
      restartTimer.current = setTimeout(() => {
        if (!shouldListen.current) return;
        try {
          const next = createRecognition(Constructor);
          next.start();
          setListening(true);
        } catch {
          setError('Speech recognition is reconnecting. Keep this screen open or tap Voice assistant to retry.');
          setListening(true);
        }
      }, delay);
    };
    return instance;
  }

  async function start(continuous = false) {
    setError('');
    clearRestart();
    shouldListen.current = true;
    continuousMode.current = continuous;
    recoveryCount.current = 0;
    setListening(true);

    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      try {
        const availability = await NativeVoiceRecognition.isAvailable();
        if (!availability.available) throw new Error('Android speech recognition is unavailable. Install or enable a speech service on your phone.');
        await removeNativeListeners();
        nativeListeners.current = [
          await NativeVoiceRecognition.addListener('transcript', event => {
            if (shouldListen.current) callback.current(event.text);
          }),
          await NativeVoiceRecognition.addListener('recognitionError', event => {
            if (!shouldListen.current) return;
            setError(event.message || 'Speech service interrupted. Reconnecting…');
            if (!event.recoverable) {
              shouldListen.current = false;
              nativeActive.current = false;
              setListening(false);
            }
          }),
          await NativeVoiceRecognition.addListener('listeningState', event => {
            if (shouldListen.current && event.listening) setError('');
          }),
        ];
        await NativeVoiceRecognition.startListening({ language: 'en-US' });
        nativeActive.current = true;
        setInputLabel('Android speech service');
        setListening(true);
        return;
      } catch (cause) {
        shouldListen.current = false;
        nativeActive.current = false;
        await removeNativeListeners();
        setListening(false);
        setError(cause instanceof Error ? cause.message : 'Android speech recognition could not start. Check microphone permission.');
        return;
      }
    }

    const Constructor = (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
    if (!Constructor) {
      shouldListen.current = false;
      setListening(false);
      setError('Voice recognition is not supported in this browser. You can still type your question.');
      return;
    }
    setInputLabel('system microphone');
    try {
      createRecognition(Constructor).start();
    } catch {
      shouldListen.current = false;
      setListening(false);
      setError('The microphone could not start. Allow microphone access and try again.');
    }
  }

  function stop() {
    shouldListen.current = false;
    clearRestart();
    recognition.current?.stop();
    recognition.current = null;
    if (nativeActive.current || Capacitor.isNativePlatform()) {
      nativeActive.current = false;
      void NativeVoiceRecognition.stopListening().catch(() => undefined);
    }
    void removeNativeListeners();
    setListening(false);
  }

  return { listening, error, inputLabel, start, stop };
}
