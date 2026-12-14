import { describe, expect, it } from 'vitest';
import { selectFamiliarFaceMatch, type FaceDescriptorCandidate } from '@/lib/face-recognition';

describe('opt-in familiar-face matching decisions', () => {
  const candidates: FaceDescriptorCandidate[] = [
    { id: 'alice', name: 'Alice', descriptor: [1, 2] },
    { id: 'alice', name: 'Alice', descriptor: [3, 4] },
    { id: 'sam', name: 'Sam', descriptor: [5, 6] },
  ];

  it('returns the strongest clear match for one saved person', () => {
    const match = selectFamiliarFaceMatch([0], candidates, (_left, right) => right[0] === 3 ? 0.82 : right[0] === 5 ? 0.55 : 0.71);
    expect(match).toMatchObject({ id: 'alice', name: 'Alice', similarity: 0.82 });
  });

  it('returns unknown when confidence is below the match threshold', () => {
    expect(selectFamiliarFaceMatch([0], candidates, () => 0.64)).toBeUndefined();
  });

  it('returns unknown when two different saved people are too close to call', () => {
    expect(selectFamiliarFaceMatch([0], candidates, (_left, right) => right[0] === 5 ? 0.78 : 0.73)).toBeUndefined();
  });

  it('ignores empty or non-finite descriptors', () => {
    expect(selectFamiliarFaceMatch([0], [
      { id: 'bad', name: 'Bad', descriptor: [Number.NaN] },
      { id: 'empty', name: 'Empty', descriptor: [] },
    ], () => 1)).toBeUndefined();
  });
});
