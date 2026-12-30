export const VOICE_WAKE_WINDOW_MS = 15000;

export type VoiceRoute = '/' | '/guidance' | '/known' | '/assistant' | '/settings' | '/sos' | '/privacy' | '/auth';
export type VoiceCommand =
  | { type: 'navigate'; to: VoiceRoute; label: string }
  | { type: 'control'; control: string; target: string; desired?: boolean }
  | { type: 'stop' }
  | { type: 'help' }
  | { type: 'question'; question: string }
  | { type: 'empty' };

const CONTROL_ALIASES: Record<string, string> = {
  camera: 'camera',
  'live guidance': 'camera',
  'live camera': 'camera',
  'object detection': 'camera',
  'movement monitoring': 'movement-monitoring',
  monitoring: 'movement-monitoring',
  'sudden jerk': 'movement-monitoring',
  'sudden jerk monitoring': 'movement-monitoring',
  'spoken feedback': 'spoken-feedback',
  'automatic spoken feedback': 'spoken-feedback',
  'touch sound': 'touch-sounds',
  'touch sounds': 'touch-sounds',
  'full camera': 'full-camera-view',
  'full camera view': 'full-camera-view',
  continue: 'continue',
  'explore first': 'explore-first',
  'read aloud': 'read-aloud',
};

export function normalizeVoiceText(text: string) {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function commandAfterWakeWord(text: string) {
  const normalized = normalizeVoiceText(text);
  // Speech recognition often transcribes the spoken letters "AI" as "I" or "eye".
  // Use real word boundaries and only accept the wake phrase near the start.
  const wakePattern = /\bvision\s+(?:ai|i|eye)\s+activate\b/;
  const match = wakePattern.exec(normalized);
  if (!match || match.index > 8) return null;
  return normalized.slice(match.index + match[0].length).trim();
}

export function voiceControlId(target: string) {
  const normalized = normalizeVoiceText(target).replace(/^the\s+/, '').replace(/\s+button$/, '');
  return CONTROL_ALIASES[normalized] ?? normalized.replace(/\s+/g, '-');
}

function navigationCommand(text: string): VoiceCommand | null {
  const match = text.match(/^(?:open|go to|take me to|navigate to|switch to|show)\s+(.+)$/);
  if (!match?.[1]) return null;
  const target = match[1].replace(/^(?:the\s+)?/, '').replace(/\s+page$/, '');
  const routes: Array<{ names: string[]; to: VoiceRoute; label: string }> = [
    { names: ['home', 'home screen'], to: '/', label: 'Home' },
    { names: ['guidance', 'live guidance', 'camera', 'live camera', 'camera guidance', 'object detection'], to: '/guidance', label: 'Live guidance' },
    { names: ['known', 'known objects', 'known people', 'library'], to: '/known', label: 'Known objects and people' },
    { names: ['assistant', 'voice assistant'], to: '/assistant', label: 'Voice assistant' },
    { names: ['settings', 'profile', 'device settings'], to: '/settings', label: 'Settings' },
    { names: ['sos', 'emergency', 'sos emergency'], to: '/sos', label: 'SOS emergency' },
    { names: ['privacy', 'privacy and safety'], to: '/privacy', label: 'Privacy and safety' },
    { names: ['sign in', 'login'], to: '/auth', label: 'Sign in' },
  ];
  const route = routes.find(item => item.names.includes(target));
  return route ? { type: 'navigate', to: route.to, label: route.label } : null;
}

export function parseVoiceCommand(input: string): VoiceCommand {
  const original = input.trim();
  const text = normalizeVoiceText(original).replace(/^please\s+/, '');
  if (!text) return { type: 'empty' };
  if (/^(?:stop listening|stop voice assistant|close voice assistant)$/.test(text)) return { type: 'stop' };
  if (/^(?:help|what can i say|voice commands|list commands)$/.test(text)) return { type: 'help' };
  if (/\bsos\b/.test(text) && /\b(?:activate|trigger|send)\b/.test(text)) return { type: 'navigate', to: '/sos', label: 'SOS emergency' };

  const navigation = navigationCommand(text);
  if (navigation) return navigation;

  if (/^show\s+(?:all|objects|people)$/.test(text)) {
    const choice = text.split(' ')[1] ?? 'all';
    return { type: 'control', control: `library-${choice}`, target: `show ${choice}` };
  }

  const direct = text.match(/^(start|stop|enable|disable|refocus|connect|disconnect)\s+(.+)$/);
  if (direct?.[1] && direct[2]) {
    if (direct[1] === 'refocus') return { type: 'control', control: 'refocus', target: 'refocus' };
    const desired = direct[1] === 'start' || direct[1] === 'enable' || direct[1] === 'connect';
    return { type: 'control', control: voiceControlId(direct[2]), target: direct[2], desired };
  }

  const toggle = text.match(/^(?:turn|switch)\s+(on|off)\s+(.+)$/);
  if (toggle?.[1] && toggle[2]) return { type: 'control', control: voiceControlId(toggle[2]), target: toggle[2], desired: toggle[1] === 'on' };

  if (/^(?:mute|unmute)\s+touch\s+sounds?$/.test(text)) {
    return { type: 'control', control: 'touch-sounds', target: 'touch sounds', desired: text.startsWith('unmute') };
  }

  const activate = text.match(/^(?:press|click|choose|select|toggle)\s+(.+)$/);
  if (activate?.[1]) return { type: 'control', control: voiceControlId(activate[1]), target: activate[1] };
  if (['continue', 'explore first', 'read aloud', 'refocus'].includes(text)) return { type: 'control', control: voiceControlId(text), target: text };

  return { type: 'question', question: original.replace(/^ask\s+/i, '').trim() };
}
