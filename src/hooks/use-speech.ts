import { useEffect, useRef, useState } from 'react';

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
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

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

  function releaseMicrophone() {
    microphoneStream.current?.getTracks().forEach(track => track.stop());
    microphoneStream.current = null;
  }

  useEffect(() => () => {
    shouldListen.current = false;
    session.current += 1;
    if (restartTimer.current) clearTimeout(restartTimer.current);
    recognition.current?.stop();
    recognition.current = null;
    releaseMicrophone();
  }, []);

  async function getPreferredMicrophone() {
    if (!navigator.mediaDevices?.getUserMedia) return null;
    const constraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    const initial = await navigator.mediaDevices.getUserMedia({ audio: constraints });
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const builtIn = devices.find(device =>
        device.kind === 'audioinput' &&
        device.deviceId !== 'default' &&
        /built.?in|internal|phone|primary mic/i.test(device.label),
      );
      if (!builtIn) {
        return { stream: initial, label: initial.getAudioTracks()[0]?.label || 'default microphone' };
      }
      const currentId = initial.getAudioTracks()[0]?.getSettings().deviceId;
      if (currentId === builtIn.deviceId) {
        return { stream: initial, label: builtIn.label || 'phone microphone' };
      }
      initial.getTracks().forEach(track => track.stop());
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { ...constraints, deviceId: { exact: builtIn.deviceId } },
      });
      return { stream, label: builtIn.label || 'phone microphone' };
    } catch {
      return { stream: initial, label: initial.getAudioTracks()[0]?.label || 'default microphone' };
    }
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
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result?.isFinal) callback.current(result[0].transcript);
      }
    };

    instance.onerror = event => {
      if (currentSession !== session.current || instance !== recognition.current) return;
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        shouldListen.current = false;
        releaseMicrophone();
        setError('Microphone access was denied. Allow access in browser settings.');
        setListening(false);
        return;
      }
      if (event.error === 'audio-capture') {
        shouldListen.current = false;
        releaseMicrophone();
        setError('No microphone was found. Check your microphone and try again.');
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
      // A stopped/previous recognition instance must never restart over a newer session.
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
        if (restartTimer.current) clearTimeout(restartTimer.current);
        restartTimer.current = setTimeout(() => {
          if (!shouldListen.current || currentSession !== session.current) return;
          try {
            const next = createRecognition(Constructor, currentSession);
            const track = microphoneStream.current?.getAudioTracks()[0];
            if (track) next.start(track);
            else next.start();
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
    const Constructor = (window as SpeechWindow).SpeechRecognition ??
      (window as SpeechWindow).webkitSpeechRecognition;
    if (!Constructor) {
      setError('Voice recognition is not supported in this browser. You can type your question instead.');
      return;
    }
    if (restartTimer.current) clearTimeout(restartTimer.current);
    shouldListen.current = false;
    session.current += 1;
    const currentSession = session.current;
    recognition.current?.stop();
    recognition.current = null;
    releaseMicrophone();
    continuousMode.current = continuous;
    recoveryCount.current = 0;
    shouldListen.current = true;
    setListening(true);

    let selected: Awaited<ReturnType<typeof getPreferredMicrophone>> = null;
    try {
      selected = await getPreferredMicrophone();
    } catch {
      // Let browser speech recognition request its own default microphone.
    }
    if (!shouldListen.current || currentSession !== session.current) {
      selected?.stream.getTracks().forEach(track => track.stop());
      return;
    }

    microphoneStream.current = selected?.stream ?? null;
    setInputLabel(selected?.label ?? 'browser microphone');
    const instance = createRecognition(Constructor, currentSession);
    try {
      const track = selected?.stream.getAudioTracks()[0];
      if (track) instance.start(track);
      else instance.start();
    } catch {
      try {
        instance.start();
      } catch {
        shouldListen.current = false;
        releaseMicrophone();
        setListening(false);
        setError('The microphone could not start. Try again.');
      }
    }
  }

  function stop() {
    shouldListen.current = false;
    session.current += 1;
    if (restartTimer.current) clearTimeout(restartTimer.current);
    restartTimer.current = null;
    const activeRecognition = recognition.current;
    recognition.current = null;
    activeRecognition?.stop();
    releaseMicrophone();
    setListening(false);
  }

  return { listening, error, inputLabel, start, stop };
}
