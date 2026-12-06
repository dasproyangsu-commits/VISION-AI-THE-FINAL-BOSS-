import { describe, expect, it, vi } from 'vitest';
import { createDistanceReadingParser, formatDistance, parseDistanceReadingLine } from '@/lib/distance-sensors';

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
});
