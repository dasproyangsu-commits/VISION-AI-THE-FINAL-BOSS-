import { describe, expect, it } from 'vitest';
import { selectKnownObjectReferences, type KnownObjectPhoto } from '@/lib/known-object-matching';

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
      .toEqual(['Blue bottle', 'Red bag', 'Keys', 'Wallet']);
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
