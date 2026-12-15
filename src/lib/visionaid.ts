import { z } from 'zod';

export const WAKE_WORD = 'VISION AI ACTIVATE';
export const itemSchema = z.object({ name: z.string().trim().min(1).max(100), kind: z.enum(['object', 'person']) });
export const instructionSchema = z.string().trim().min(1).max(1000);
export function normalizeKnownItemKind(kind: string | null | undefined): 'object' | 'person' | null {
  const normalized = kind?.trim().toLowerCase();
  if (normalized === 'person' || normalized === 'people' || normalized === 'persons') return 'person';
  if (normalized === 'object' || normalized === 'objects') return 'object';
  return null;
}

export function isWakeWord(text: string) {
  const normalized = text.toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  return normalized.includes(WAKE_WORD);
}
export function speak(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.95;
  window.speechSynthesis.speak(utterance);
}

export const pageMeta = (title: string, description: string) => ({ meta: [
  { title: `${title} | VISIONAID-AI` }, { name: 'description', content: description },
  { property: 'og:title', content: `${title} | VISIONAID-AI` }, { property: 'og:description', content: description },
  { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
] });

