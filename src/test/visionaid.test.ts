import { describe, expect, it } from 'vitest';
import { isWakeWord, itemSchema, instructionSchema } from '@/lib/visionaid';
import { formatShortDetections, hasDeviceMotion, hasVisualMotion, isFrameInFocus, objectPosition } from '@/lib/camera';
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
  it('keeps object detection output short and capped for busy frames', () => {
    const result = formatShortDetections([
      { class: 'chair', bbox: [10, 0, 80, 100], score: 0.92 },
      { class: 'chair', bbox: [20, 0, 80, 100], score: 0.85 },
      { class: 'cup', bbox: [400, 0, 60, 60], score: 0.88 },
      { class: 'book', bbox: [410, 0, 70, 70], score: 0.8 },
      { class: 'person', bbox: [760, 0, 100, 200], score: 0.78 },
      { class: 'bottle', bbox: [780, 0, 50, 80], score: 0.7 },
    ], 900);
    expect(result.items).toHaveLength(4);
    expect(result.spoken).toBe('2 chairs left, cup center, book center, person right');
  });
  it('detects user movement from device acceleration or frame change', () => {
    expect(hasDeviceMotion({ x: 0.1, y: 0.1, z: 0.1 })).toBe(false);
    expect(hasDeviceMotion({ x: 1.5, y: 0.2, z: 0 })).toBe(true);
    const still = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
    const moved = new Uint8ClampedArray([160, 160, 160, 255, 40, 40, 40, 255]);
    expect(hasVisualMotion(still, still)).toBe(false);
    expect(hasVisualMotion(still, moved)).toBe(true);
  });
  it('distinguishes sharp in-focus frames from blurry flat frames', () => {
    const w = 6;
    const h = 6;
    const blurry = new Uint8ClampedArray(w * h * 4).fill(128);
    const sharp = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const v = (x + y) % 2 === 0 ? 255 : 0;
        const i = (y * w + x) * 4;
        sharp[i] = v; sharp[i + 1] = v; sharp[i + 2] = v; sharp[i + 3] = 255;
      }
    }
    expect(isFrameInFocus(blurry, w, h)).toBe(false);
    expect(isFrameInFocus(sharp, w, h)).toBe(true);
  });
  it('uses the device coordinates in the shared location', () => {
    expect(locationMessage(22.5726, 88.3639, 15)).toContain('https://maps.google.com/?q=22.572600,88.363900');
    expect(() => locationMessage(91, 88, 10)).toThrow();
  });
});