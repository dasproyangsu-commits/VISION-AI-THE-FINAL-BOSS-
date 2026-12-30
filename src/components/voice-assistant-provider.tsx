import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { AudioLines, Mic, MicOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/components/auth-provider';
import { useSpeech } from '@/hooks/use-speech';
import { askVisionAid } from '@/lib/personal.functions';
import { askGuestVoiceQuestion } from '@/lib/guest-voice-assistant';
import { speak } from '@/lib/visionaid';
import { commandAfterWakeWord, normalizeVoiceText, parseVoiceCommand, VOICE_WAKE_WINDOW_MS, type VoiceCommand, type VoiceRoute } from '@/lib/voice-commands';

const CONTROL_ROUTES: Record<string, VoiceRoute> = {
  camera: '/guidance',
  refocus: '/guidance',
  'full-camera-view': '/guidance',
  'movement-monitoring': '/sos',
  'spoken-feedback': '/settings',
  'distance-sensors': '/settings',
  'library-all': '/known',
  'library-objects': '/known',
  'library-people': '/known',
};

const HELP = 'Say Vision AI Activate, then open live guidance, start camera, stop camera, open SOS, enable monitoring, turn on spoken feedback, mute touch sounds, connect distance sensors, show people, continue, or ask a question.';

function controlState(element: HTMLElement) {
  const value = element.getAttribute('aria-checked') ?? element.getAttribute('aria-pressed');
  return value === null ? undefined : value === 'true';
}

function accessibleName(element: HTMLElement) {
  return normalizeVoiceText(element.getAttribute('aria-label') ?? element.textContent ?? '');
}

function availableControls() {
  return Array.from(document.querySelectorAll<HTMLElement>('button, a[href], [role="switch"], [data-voice-control]')).filter(element => {
    if (element.hasAttribute('disabled') || element.getAttribute('aria-disabled') === 'true' || element.dataset['voiceExclude'] === 'true') return false;
    if (element.getClientRects().length === 0) return false;
    const name = accessibleName(element);
    return !/\b(?:delete|remove|sign out|log out)\b/.test(name);
  });
}

function findControl(command: Extract<VoiceCommand, { type: 'control' }>) {
  const controls = availableControls();
  const identified = controls.find(element => element.dataset['voiceControl'] === command.control);
  if (identified) return identified;
  const target = normalizeVoiceText(command.target).replace(/^the\s+/, '').replace(/\s+button$/, '');
  if (!target || /\b(?:activate sos|trigger sos|send sos)\b/.test(target)) return undefined;
  return controls.find(element => accessibleName(element) === target)
    ?? controls.find(element => target.length >= 4 && accessibleName(element).includes(target));
}

type VoiceAssistantState = {
  listening: boolean;
  busy: boolean;
  status: string;
  answer: string;
  toggle: () => void;
  stop: () => void;
};

const VoiceAssistantContext = createContext<VoiceAssistantState | null>(null);

export function VoiceAssistantProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const ask = useServerFn(askVisionAid);
  const [status, setStatus] = useState('Start voice assistance, then say VISION AI ACTIVATE.');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const awakeUntil = useRef(0);
  const pendingControl = useRef<Extract<VoiceCommand, { type: 'control' }> | null>(null);

  function announce(message: string) {
    setStatus(message);
    speak(message);
  }

  function operateControl(command: Extract<VoiceCommand, { type: 'control' }>) {
    const element = findControl(command);
    if (!element) return false;
    const current = controlState(element);
    if (command.desired !== undefined && current === command.desired) {
      announce(`${command.target} is already ${command.desired ? 'on' : 'off'}.`);
    } else {
      element.click();
      announce(`Command sent: ${command.target}.`);
    }
    return true;
  }

  async function execute(command: VoiceCommand) {
    if (command.type === 'empty') return;
    if (command.type === 'stop') {
      speech.stop();
      announce('Voice assistant stopped.');
      return;
    }
    if (command.type === 'help') {
      announce(HELP);
      return;
    }
    if (command.type === 'navigate') {
      setAnswer('');
      await navigate({ to: command.to });
      announce(command.to === '/sos' ? 'SOS emergency opened. To send an alert, hold the SOS button for one second.' : `${command.label} opened.`);
      return;
    }
    if (command.type === 'control') {
      if (operateControl(command)) return;
      const route = CONTROL_ROUTES[command.control];
      if (route && route !== location.pathname) {
        pendingControl.current = command;
        await navigate({ to: route });
        announce(`Opening the page for ${command.target}.`);
      } else announce(`I could not find ${command.target} on this screen. Open its page or say help.`);
      return;
    }

    // Route only questions that clearly refer to the live camera through image analysis.
    // General knowledge questions must use the free text-answer path, even on the guidance screen.
    const asksAboutLiveView = /\b(?:camera|image|photo|picture|scene|surroundings|in front of me|around me|what do you see|read (?:the )?text|text in (?:this|the) (?:image|photo|picture))\b/i.test(command.question);
    if (location.pathname === '/guidance' && asksAboutLiveView) {
      window.dispatchEvent(new CustomEvent('visionaid:voice-question', { detail: command.question }));
      setStatus('Asking about the current camera view…');
      return;
    }
    if (location.pathname === '/assistant' && /^remember\s+/i.test(command.question)) {
      window.dispatchEvent(new CustomEvent('visionaid:remember', { detail: command.question.slice(9) }));
      return;
    }
    if (!user) {
      if (busy) return;
      setBusy(true);
      setAnswer('');
      setStatus('Searching the internet for an answer…');
      try {
        const result = await askGuestVoiceQuestion(command.question, true);
        setAnswer(result.answer);
        setStatus(`Answer found from ${result.sourceTitle}.`);
        speak(result.answer);
      } catch (error) {
        announce(error instanceof Error ? error.message : 'The internet assistant could not answer right now. Check your connection and try again.');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (busy) return;
    setBusy(true);
    setAnswer('');
    setStatus('Finding your answer…');
    try {
      const request = { data: { question: command.question, readText: false, short: true, webSearch: true } };
      let timeout: ReturnType<typeof window.setTimeout> | undefined;
      const response = (async () => {
        try { return await ask(request); }
        catch {
          setStatus('Connection interrupted. Trying once more…');
          await new Promise(resolve => window.setTimeout(resolve, 400));
          return ask(request);
        }
      })();
      let result: Awaited<ReturnType<typeof ask>>;
      try {
        result = await Promise.race([
          response,
          new Promise<never>((_, reject) => {timeout = window.setTimeout(() => reject(new Error('VOICE_ANSWER_TIMEOUT')), 20000);}),
        ]);
      } finally { if (timeout) window.clearTimeout(timeout); }
      setAnswer(result.answer);
      setStatus('Answer ready.');
      speak(result.answer);
    } catch (error) {
      announce(error instanceof Error && error.message === 'VOICE_ANSWER_TIMEOUT'
        ? 'The answer service is taking too long. Check your internet connection and try a shorter question.'
        : 'The assistant could not answer right now. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function onTranscript(text: string) {
    const wakeCommand = commandAfterWakeWord(text);
    if (wakeCommand === null && Date.now() > awakeUntil.current) {
      setStatus('Say VISION AI ACTIVATE before your command.');
      return;
    }
    const command = wakeCommand ?? text.trim();
    awakeUntil.current = 0;
    if (!command) {
      awakeUntil.current = Date.now() + VOICE_WAKE_WINDOW_MS;
      announce('Vision AI activated. What would you like to do?');
      return;
    }
    setAnswer('');
    void execute(parseVoiceCommand(command));
  }

  const speech = useSpeech(onTranscript);

  const toggle = useCallback(() => {
    if (speech.listening) {
      speech.stop();
      setStatus('Voice assistant stopped.');
      return;
    }
    setAnswer('');
    setStatus('Listening. Say VISION AI ACTIVATE followed by a command.');
    speech.start(true);
  }, [speech]);

  useEffect(() => {
    if (speech.error) setStatus(speech.error);
  }, [speech.error]);

  useEffect(() => {
    if (speech.listening && speech.inputLabel) setStatus(`Listening with ${speech.inputLabel}. Say VISION AI ACTIVATE followed by your question.`);
  }, [speech.inputLabel, speech.listening]);

  useEffect(() => {
    const pending = pendingControl.current;
    if (!pending) return;
    const timer = window.setTimeout(() => {
      if (operateControl(pending)) pendingControl.current = null;
      else announce(`I could not find ${pending.target}. Say help for available commands.`);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  const value = { listening: speech.listening, busy, status, answer, toggle, stop: speech.stop };
  return <VoiceAssistantContext.Provider value={value}>
    {children}
    <aside className="global-voice" aria-label="Global voice assistant">
      {(speech.listening || busy || (answer && location.pathname !== '/assistant')) && <div className="global-voice-panel">
        <div className="global-voice-panel-heading"><AudioLines aria-hidden="true" /><strong>{busy ? 'Thinking' : speech.listening ? 'Voice control active' : 'VISIONAID-AI'}</strong><Button variant="ghost" size="icon" aria-label="Dismiss voice message" onClick={() => { setAnswer(''); setStatus(speech.listening ? 'Listening for VISION AI ACTIVATE.' : ''); }}><X /></Button></div>
        {answer && location.pathname !== '/assistant' && <p className="global-voice-answer">{answer}</p>}
        <p role="status" aria-live="polite">{status}</p>
      </div>}
      <Button variant="glow" className="global-voice-trigger" aria-label={speech.listening ? 'Stop voice assistant' : 'Start voice assistant'} aria-pressed={speech.listening} onClick={toggle}>
        {speech.listening ? <MicOff /> : <Mic />}<span className="global-voice-trigger-label">{speech.listening ? 'Listening' : 'Voice assistant'}</span>
      </Button>
    </aside>
  </VoiceAssistantContext.Provider>;
}

export function useVoiceAssistant() {
  const context = useContext(VoiceAssistantContext);
  if (!context) throw new Error('Voice assistant controls need the voice assistant provider.');
  return context;
}

