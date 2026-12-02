import { describe, expect, it } from 'vitest';
import { isWakeWord, itemSchema, instructionSchema } from '@/lib/visionaid';
import { objectPosition } from '@/lib/camera';
import { locationMessage } from '@/lib/location';

describe('Assistant commands and personal input', () => {
  it('recognizes VISION AI ACTIVATE regardless of case and punctuation', () => {
    expect(isWakeWord('Vision AI activate!')).toBe(true);
    expect(isWakeWord('activate')).toBe(false);
  });
  it('accepts both known objects and people', () => {
    expect(itemSchema.parse({name: 'Bottle', kind: 'object'}).kind).toBe('object');
    expect(itemSchema.parse({name: 'Friend', kind: 'person'}).kind).toBe('person');
    expect(itemSchema.safeParse({name: '', kind: 'object'}).success).toBe(false);
  });
  it('rejects empty saved instructions', () => {
    expect(instructionSchema.safeParse('   ').success).toBe(false);
    expect(instructionSchema.parse(' Speak slowly ')).toBe('Speak slowly');
  });
});
describe('Camera positions and SOS location', () => {
  it('reports image-relative positions without claiming a distance', () => {
    expect(objectPosition(0, 100, 900)).toBe('left');
    expect(objectPosition(400, 100, 900)).toBe('center');
    expect(objectPosition(800, 100, 900)).toBe('right');
  });
  it('uses the device coordinates in the shared location', () => {
    expect(locationMessage(22.5726, 88.3639, 15)).toContain('https://maps.google.com/?q=22.572600,88.363900');
    expect(() => locationMessage(91, 88, 10)).toThrow();
  });
});