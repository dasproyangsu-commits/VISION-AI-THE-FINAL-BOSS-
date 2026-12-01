import { useEffect, useState } from 'react';

export function useTouchSound() {
  const [soundEnabled, setSoundEnabled] = useState(true);

  useEffect(() => {
    try { setSoundEnabled(localStorage.getItem('visionaid-touch-sound') !== 'off'); } catch { /* Storage can be unavailable. */ }
  }, []);

  useEffect(() => {
    if (!soundEnabled) return;
    let audio: AudioContext | undefined;
    let lastTouch = -Infinity;
    let disposed = false;
    function touch(event: PointerEvent) {
      if (!event.isTrusted || !event.isPrimary || event.button !== 0) return;
      if (event.target instanceof Element && event.target.closest('[data-touch-sound-toggle], input, textarea, select')) return;
      if (window.speechSynthesis?.speaking || performance.now() - lastTouch < 350) return;
      lastTouch = performance.now();
      try {
        if (!('AudioContext' in window)) return;
        audio ??= new AudioContext();
        const context = audio;
        void context.resume().then(() => {
          if (disposed || context.state !== 'running') return;
          const now = context.currentTime;
          // A short, low-volume rising chime, not continuous background audio.
          [660, 880].forEach((frequency, index) => {
            const oscillator = context.createOscillator();
            const envelope = context.createGain();
            const start = now + index * 0.045;
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(frequency, start);
            envelope.gain.setValueAtTime(0, start);
            envelope.gain.linearRampToValueAtTime(0.025, start + 0.015);
            envelope.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
            oscillator.connect(envelope);
            envelope.connect(context.destination);
            oscillator.start(start);
            oscillator.stop(start + 0.24);
            oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
          });
        }).catch(() => { /* Audio restrictions must never interrupt interaction. */ });
      } catch { /* Continue silently when sound is unavailable. */ }
    }
    document.addEventListener('pointerdown', touch, { passive: true });
    return () => {
      disposed = true;
      document.removeEventListener('pointerdown', touch);
      if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
    };
  }, [soundEnabled]);

  function toggleSound() {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try { localStorage.setItem('visionaid-touch-sound', next ? 'on' : 'off'); } catch { /* Keep the session preference. */ }
  }

  return { soundEnabled, toggleSound };
}