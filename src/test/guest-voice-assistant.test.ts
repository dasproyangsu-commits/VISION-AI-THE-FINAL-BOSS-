import { afterEach, describe, expect, it, vi } from 'vitest';
import { askGuestVoiceQuestion } from '@/lib/guest-voice-assistant';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('guest internet voice assistant', () => {
  it('answers a question through the public knowledge API without an account', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ query: { search: [{ title: 'Photosynthesis', pageid: 123 }] } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ query: { pages: { '123': { title: 'Photosynthesis', extract: 'Plants convert light energy into chemical energy.' } } } }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const result = await askGuestVoiceQuestion('What is photosynthesis?');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.answer).toContain('Plants convert light energy');
    expect(result.sourceTitle).toBe('Photosynthesis');
    expect(result.sourceUrl).toContain('wikipedia.org/wiki/Photosynthesis');
  });

  it('gives a useful message when no article matches', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ query: { search: [] } }),
    }));
    await expect(askGuestVoiceQuestion('unfindable topic')).rejects.toThrow('I could not find a useful article');
  });
});
