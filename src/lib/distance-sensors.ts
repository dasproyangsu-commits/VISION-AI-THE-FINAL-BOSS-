export const DISTANCE_BAUD_RATE = 9600;
export const DISTANCE_MIN_CM = 2;
export const DISTANCE_MAX_CM = 300;

export type DistanceValue = number | null;

export interface DistanceReading {
  left: DistanceValue;
  center: DistanceValue;
  right: DistanceValue;
  receivedAt: number;
}

function parseDistance(value: string): DistanceValue | undefined {
  if (value === 'NO_OBJECT_AVAILABLE') return null;
  if (!/^\d+$/.test(value)) return undefined;
  const distance = Number(value);
  return Number.isInteger(distance) && distance >= DISTANCE_MIN_CM && distance <= DISTANCE_MAX_CM
    ? distance
    : undefined;
}

/** Parses one complete Arduino line in the exact L,C,R order supplied by the sketch. */
export function parseDistanceReadingLine(line: string, receivedAt = Date.now()): DistanceReading | undefined {
  const match = /^L:(NO_OBJECT_AVAILABLE|\d+),C:(NO_OBJECT_AVAILABLE|\d+),R:(NO_OBJECT_AVAILABLE|\d+)$/.exec(line.trim());
  if (!match?.[1] || !match[2] || !match[3]) return undefined;
  const left = parseDistance(match[1]);
  const center = parseDistance(match[2]);
  const right = parseDistance(match[3]);
  if (left === undefined || center === undefined || right === undefined) return undefined;
  return { left, center, right, receivedAt };
}

/** Handles USB chunks that split a serial line or contain several lines at once. */
export function createDistanceReadingParser(onReading: (reading: DistanceReading) => void) {
  let buffer = '';

  function consume(line: string) {
    const reading = parseDistanceReadingLine(line);
    if (reading) onReading(reading);
  }

  return {
    push(chunk: string) {
      buffer += chunk;
      const lines = buffer.split(/\r\n|\n|\r/);
      buffer = lines.pop() ?? '';
      lines.forEach(consume);
    },
    finish() {
      const remaining = buffer;
      buffer = '';
      if (remaining.trim()) consume(remaining);
    },
    reset() {
      buffer = '';
    },
  };
}

export function formatDistance(value: DistanceValue | undefined) {
  if (value === null) return 'No object';
  return value === undefined ? '—' : `${value} cm`;
}
