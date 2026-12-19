import { describe, expect, it } from 'vitest';
import { cosineSimilarity, selectKnownObjectReferences, type KnownObjectPhoto } from '@/lib/known-object-matching';

const references: KnownObjectPhoto[] = [
  { id: '1', name: 'Blue bottle', kind: 'object', imageUrl: 'https://example.test/bottle.jpg' },
  { id: '2', name: 'Alex', kind: 'person', imageUrl: 'https://example.test/person.jpg' },
  { id: '3', name: 'Empty photo', kind: 'object', imageUrl: '' },
  { id: '4', name: 'Red bag', kind: 'object', imageUrl: 'https://example.test/bag.jpg' },
  { id: '5', name: 'Keys', kind: 'object', imageUrl: 'https://example.test/keys.jpg' },
  { id: '6', name: 'Wallet', kind: 'object', imageUrl: 'https://example.test/wallet.jpg' },
  { id: '7', name: 'Umbrella', kind: 'object', imageUrl: 'https://example.test/umbrella.jpg' },
  { id: '8', name: 'Legacy plural object', kind: 'objects', imageUrl: 'https://example.test/legacy.jpg' },
];

describe('saved object reference selection', () => {
  it('includes only saved object photos with a usable image URL', () => {
    expect(selectKnownObjectReferences(references).map(item => item.name))
      .toEqual(['Blue bottle', 'Red bag', 'Keys', 'Wallet', 'Umbrella', 'Legacy plural object']);
  });

  it('includes more than the previous four-reference cap by default', () => {
    expect(selectKnownObjectReferences(references)).toHaveLength(6);
  });

  it('respects a smaller reference limit and supports zero references', () => {
    expect(selectKnownObjectReferences(references, 2)).toHaveLength(2);
    expect(selectKnownObjectReferences(references, 0)).toEqual([]);
  });

  it('recognizes legacy plural object categories', () => {
    expect(selectKnownObjectReferences(references, 10).map(item => item.name)).toContain('Legacy plural object');
  });

  it('does not treat saved people photos as object references', () => {
    expect(selectKnownObjectReferences(references).some(item => item.kind === 'person')).toBe(false);
  });
});


describe('local visual similarity math', () => {
  it('returns 1 for identical feature vectors', () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1);
  });

  it('returns 0 for orthogonal feature vectors', () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
  });

  it('returns 0 for empty or mismatched vectors', () => {
    expect(cosineSimilarity([], [])).toBe(0);
    expect(cosineSimilarity([1, 2], [1])).toBe(0);
  });
});
