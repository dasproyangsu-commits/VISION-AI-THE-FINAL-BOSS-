import { describe, expect, it, vi } from 'vitest';
import { createDistanceReadingParser, formatDistance, parseDistanceReadingLine, summarizeSensorReadings } from '@/lib/distance-sensors';

describe('Arduino three-sensor readings', () => {
  it('parses the supplied L,C,R protocol at concrete centimetre values', () => {
    expect(parseDistanceReadingLine('L:25,C:140,R:300', 1234)).toEqual({ left: 25, center: 140, right: 300, receivedAt: 1234 });
  });

  it('preserves NO_OBJECT_AVAILABLE separately for each sensor', () => {
    expect(parseDistanceReadingLine('L:NO_OBJECT_AVAILABLE,C:42,R:NO_OBJECT_AVAILABLE')).toMatchObject({ left: null, center: 42, right: null });
    expect(formatDistance(null)).toBe('No object');
  });

  it('joins USB chunks and parses several complete lines without mixing readings', () => {
    const onReading = vi.fn();
    const parser = createDistanceReadingParser(onReading);
    parser.push('VISIONAID_READY\r\nL:10,C:NO_OBJECT');
    expect(onReading).not.toHaveBeenCalled();
    parser.push('_AVAILABLE,R:80\nL:11,C:12,R:13\r\n');
    expect(onReading).toHaveBeenNthCalledWith(1, expect.objectContaining({ left: 10, center: null, right: 80 }));
    expect(onReading).toHaveBeenNthCalledWith(2, expect.objectContaining({ left: 11, center: 12, right: 13 }));
  });

  it('ignores malformed, reordered, negative and out-of-range lines', () => {
    expect(parseDistanceReadingLine('C:20,L:10,R:30')).toBeUndefined();
    expect(parseDistanceReadingLine('L:-1,C:20,R:30')).toBeUndefined();
    expect(parseDistanceReadingLine('L:1,C:20,R:30')).toBeUndefined();
    expect(parseDistanceReadingLine('L:10,C:301,R:30')).toBeUndefined();
    expect(parseDistanceReadingLine('not a reading')).toBeUndefined();
  });

  it('summarizes sample rate and per-sensor response over recent readings', () => {
    const readings = [
      { left: 10, center: null, right: 30, receivedAt: 1000 },
      { left: 20, center: 40, right: null, receivedAt: 2000 },
      { left: 30, center: 60, right: 50, receivedAt: 3000 },
    ];
    expect(summarizeSensorReadings(readings, 3500)).toEqual({
      sampleCount: 3,
      readingsPerSecond: 1,
      isStale: false,
      sensors: {
        left: { detectedCount: 3, noObjectCount: 0, detectionPercent: 100, minimumCm: 10, maximumCm: 30, averageCm: 20 },
        center: { detectedCount: 2, noObjectCount: 1, detectionPercent: 67, minimumCm: 40, maximumCm: 60, averageCm: 50 },
        right: { detectedCount: 2, noObjectCount: 1, detectionPercent: 67, minimumCm: 30, maximumCm: 50, averageCm: 40 },
      },
    });
  });

  it('reports an empty or delayed stream as stale without inventing a sample rate', () => {
    expect(summarizeSensorReadings([], 5000)).toMatchObject({ sampleCount: 0, readingsPerSecond: 0, isStale: true });
    expect(summarizeSensorReadings([{ left: null, center: null, right: null, receivedAt: 1000 }], 4000).isStale).toBe(true);
  });
});
