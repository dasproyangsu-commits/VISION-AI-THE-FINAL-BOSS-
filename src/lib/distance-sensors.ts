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

export interface SensorDiagnostics {
  sampleCount: number;
  readingsPerSecond: number;
  isStale: boolean;
  sensors: Record<'left' | 'center' | 'right', {
    detectedCount: number;
    noObjectCount: number;
    detectionPercent: number;
    minimumCm: number | null;
    maximumCm: number | null;
    averageCm: number | null;
  }>;
}

/** Summarizes recent wire readings; this is a connectivity check, not sensor calibration. */
export function summarizeSensorReadings(
  readings: readonly DistanceReading[],
  now = Date.now(),
  staleAfterMs = 2500,
): SensorDiagnostics {
  const window = readings.slice(-60);
  const first = window[0];
  const last = window.at(-1);
  const durationSeconds = first && last ? Math.max(0, (last.receivedAt - first.receivedAt) / 1000) : 0;
  const sensors = {} as SensorDiagnostics['sensors'];

  for (const side of ['left', 'center', 'right'] as const) {
    const values = window.map(reading => reading[side]);
    const detected = values.filter((value): value is number => value !== null);
    sensors[side] = {
      detectedCount: detected.length,
      noObjectCount: values.length - detected.length,
      detectionPercent: values.length ? Math.round((detected.length / values.length) * 100) : 0,
      minimumCm: detected.length ? Math.min(...detected) : null,
      maximumCm: detected.length ? Math.max(...detected) : null,
      averageCm: detected.length ? Math.round(detected.reduce((sum, value) => sum + value, 0) / detected.length) : null,
    };
  }

  return {
    sampleCount: window.length,
    readingsPerSecond: durationSeconds > 0 ? Math.round(((window.length - 1) / durationSeconds) * 10) / 10 : 0,
    isStale: !last || now - last.receivedAt > staleAfterMs,
    sensors,
  };
}

function parseDistance(value: string): DistanceValue | undefined {
  if (value.toUpperCase() === 'NO_OBJECT_AVAILABLE') return null;
  if (!/^\d+$/.test(value)) return undefined;
  const distance = Number(value);
  return Number.isFinite(distance) && distance >= DISTANCE_MIN_CM && distance <= DISTANCE_MAX_CM
    ? distance
    : undefined;
}

/** Parses one complete Arduino line in the exact L,C,R order supplied by the sketch. */
export function parseDistanceReadingLine(line: string, receivedAt = Date.now()): DistanceReading | undefined {
  const match = /^\s*L:\s*(NO_OBJECT_AVAILABLE|\d+)\s*,\s*C:\s*(NO_OBJECT_AVAILABLE|\d+)\s*,\s*R:\s*(NO_OBJECT_AVAILABLE|\d+)\s*$/i.exec(line);
  if (!match?.[1] || !match[2] || !match[3]) return undefined;
  const left = parseDistance(match[1]);
  const center = parseDistance(match[2]);
  const right = parseDistance(match[3]);
  if (left === undefined || center === undefined || right === undefined) return undefined;
  return { left, center, right, receivedAt };
}

/** Handles USB chunks that split a serial line or contain several lines at once. */
export function createDistanceReadingParser(onReading: (reading: DistanceReading) => void, onInvalidLine?: (line: string) => void) {
  let buffer = '';

  function consume(line: string) {
    const reading = parseDistanceReadingLine(line);
    if (reading) onReading(reading);
    else if (line.trim()) onInvalidLine?.(line.trim());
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

