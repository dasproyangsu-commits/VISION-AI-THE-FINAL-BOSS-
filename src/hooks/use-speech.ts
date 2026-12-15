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
  start: (audioTrack?: MediaStreamTrack) => void;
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
  const session = useRef(0);
  const microphoneStream = useRef<MediaStream | null>(null);
  const nativeListeners = useRef<PluginListenerHandle[]>([]);
  const nativeActive = useRef(false);

  function releaseMicrophone() {
    microphoneStream.current?.getTracks().forEach(track => track.stop());
    microphoneStream.current = null;
  }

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
    session.current += 1;
    clearRestart();
    recognition.current?.stop();
    recognition.current = null;
    releaseMicrophone();
    if (nativeActive.current) void NativeVoiceRecognition.stopListening().catch(() => undefined);
    void removeNativeListeners();
  }, []);

  async function getPreferredMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) return null;
    // Respect Android's selected default input, including a connected headset mic.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const track = stream.getAudioTracks()[0];
    return { stream, label: track?.label || 'default microphone' };
  }

  function createRecognition(
    Constructor: NonNullable<SpeechWindow['SpeechRecognition']>,
    currentSession: number,
  ) {
    const instance = new Constructor();
    recognition.current = instance;
    instance.continuous = continuousMode.current;
    instance.interimResults = false;
    instance.lang = 'en-US';

    instance.onresult = event => {
      if (currentSession !== session.current || instance !== recognition.current) return;
      recoveryCount.current = 0;
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        if (result?.isFinal && result[0]?.transcript.trim()) callback.current(result[0].transcript);
      }
    };

    instance.onerror = event => {
      if (currentSession !== session.current || instance !== recognition.current) return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        shouldListen.current = false;
        releaseMicrophone();
        setError('Microphone access was denied. Allow access in app settings.');
        setListening(false);
        return;
      }
      if (event.error === 'audio-capture') {
        shouldListen.current = false;
        releaseMicrophone();
        setError('No microphone input was found. Check your phone or headset microphone.');
        setListening(false);
        return;
      }
      if (event.error === 'network' || event.error === 'no-speech' || event.error === 'aborted') {
        setError(event.error === 'network' ? 'Speech service interrupted. Reconnecting…' : 'Listening again…');
        return;
      }
      shouldListen.current = false;
      setError('Voice recognition stopped. Try again or type your question.');
      setListening(false);
    };

    instance.onend = () => {
      if (currentSession !== session.current || instance !== recognition.current) return;
      if (shouldListen.current && continuousMode.current) {
        if (recoveryCount.current >= 6) {
          shouldListen.current = false;
          setListening(false);
          setError('Voice recognition keeps disconnecting. Check your connection and start it again.');
          releaseMicrophone();
          return;
        }
        recoveryCount.current += 1;
        clearRestart();
        restartTimer.current = setTimeout(() => {
          if (!shouldListen.current || currentSession !== session.current) return;
          try {
            const next = createRecognition(Constructor, currentSession);
            const track = microphoneStream.current?.getAudioTracks()[0];
            if (track) next.start(track); else next.start();
            setListening(true);
          } catch {
            shouldListen.current = false;
            setError('The microphone could not restart. Tap Voice assistant to try again.');
            setListening(false);
            releaseMicrophone();
          }
        }, Math.min(250 * 2 ** (recoveryCount.current - 1), 3000));
      } else {
        setListening(false);
        releaseMicrophone();
      }
    };
    return instance;
  }

  async function start(continuous = false) {
    setError('');
    clearRestart();
    shouldListen.current = false;
    session.current += 1;
    const currentSession = session.current;
    recognition.current?.stop();
    recognition.current = null;
    releaseMicrophone();
    if (nativeActive.current || Capacitor.isNativePlatform()) {
      nativeActive.current = false;
      await NativeVoiceRecognition.stopListening().catch(() => undefined);
    }
    await removeNativeListeners();
    continuousMode.current = continuous;
    recoveryCount.current = 0;
    shouldListen.current = true;
    setListening(true);

    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      try {
        const availability = await NativeVoiceRecognition.isAvailable();
        if (!availability.available) throw new Error('Android speech recognition is unavailable. Enable a speech service on your phone.');
        nativeListeners.current = [
          await NativeVoiceRecognition.addListener('transcript', event => {
            if (shouldListen.current && currentSession === session.current) callback.current(event.text);
          }),
          await NativeVoiceRecognition.addListener('recognitionError', event => {
            if (!shouldListen.current || currentSession !== session.current) return;
            setError(event.message || 'Speech service interrupted. Reconnecting…');
            if (!event.recoverable) {
              shouldListen.current = false;
              nativeActive.current = false;
              setListening(false);
            }
          }),
          await NativeVoiceRecognition.addListener('listeningState', event => {
            if (shouldListen.current && currentSession === session.current && event.listening) setError('');
          }),
        ];
        if (!shouldListen.current || currentSession !== session.current) {
          await removeNativeListeners();
          return;
        }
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

    let selected: Awaited<ReturnType<typeof getPreferredMicrophone>> = null;
    try {
      selected = await getPreferredMicrophone();
    } catch {
      // Fall back to the browser's default microphone if explicit routing is unavailable.
    }
    if (!shouldListen.current || currentSession !== session.current) {
      selected?.stream.getTracks().forEach(track => track.stop());
      return;
    }
    microphoneStream.current = selected?.stream ?? null;
    setInputLabel(selected?.label ?? 'system microphone');
    try {
      const instance = createRecognition(Constructor, currentSession);
      const track = selected?.stream.getAudioTracks()[0];
      if (track) instance.start(track); else instance.start();
    } catch {
      shouldListen.current = false;
      releaseMicrophone();
      setListening(false);
      setError('The microphone could not start. Allow microphone access and try again.');
    }
  }

  function stop() {
    shouldListen.current = false;
    session.current += 1;
    clearRestart();
    const activeRecognition = recognition.current;
    recognition.current = null;
    activeRecognition?.stop();
    releaseMicrophone();
    if (nativeActive.current || Capacitor.isNativePlatform()) {
      nativeActive.current = false;
      void NativeVoiceRecognition.stopListening().catch(() => undefined);
    }
    void removeNativeListeners();
    setListening(false);
  }

  return { listening, error, inputLabel, start, stop };
}
