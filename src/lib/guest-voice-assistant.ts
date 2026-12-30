export interface GuestVoiceAnswer {
  answer: string;
  sourceTitle: string;
  sourceUrl: string;
}

/**
 * Public, no-account knowledge lookup for the locally bundled Android app.
 * Uses Wikipedia's public MediaWiki API directly so guest mode does not depend
 * on a signed-in Supabase session or a hosted server function.
 */
export async function askGuestVoiceQuestion(question: string, short = true): Promise<GuestVoiceAnswer> {
  const query = question.trim().replace(/^ask\\s+/i, '').replace(/[?!.]+$/g, '').trim();
  if (!query) throw new Error('Please say or enter a question.');

  const request = async (url: URL) => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(response.status === 429
        ? 'The free knowledge service is busy. Please wait a moment and try again.'
        : 'The free internet knowledge service is temporarily unavailable.');
      return await response.json() as Record<string, unknown>;
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('The internet answer is taking too long. Check your connection and try again.');
      }
      throw error;
    } finally {
      window.clearTimeout(timeout);
    }
  };

  const searchUrl = new URL('https://en.wikipedia.org/w/api.php');
  searchUrl.search = new URLSearchParams({
    action: 'query',
    list: 'search',
    srsearch: query,
    srlimit: '1',
    format: 'json',
    origin: '*',
  }).toString();
  const searchData = await request(searchUrl) as {
    query?: { search?: Array<{ title?: string; pageid?: number }> };
  };
  const hit = searchData.query?.search?.[0];
  if (!hit?.title || !hit.pageid) {
    throw new Error('I could not find a useful article for that question. Try asking with a shorter topic name.');
  }

  const extractUrl = new URL('https://en.wikipedia.org/w/api.php');
  extractUrl.search = new URLSearchParams({
    action: 'query',
    pageids: String(hit.pageid),
    prop: 'extracts',
    explaintext: '1',
    exintro: '1',
    exchars: short ? '850' : '2200',
    redirects: '1',
    format: 'json',
    origin: '*',
  }).toString();
  const extractData = await request(extractUrl) as {
    query?: { pages?: Record<string, { title?: string; extract?: string }> };
  };
  const page = Object.values(extractData.query?.pages ?? {})[0];
  const extract = page?.extract?.replace(/\\s+/g, ' ').trim();
  if (!extract) throw new Error('The article did not contain a readable answer. Try rephrasing your question.');

  const title = page.title ?? hit.title;
  return {
    answer: `${title}. ${extract} This answer is based on the Wikipedia article, ${title}.`,
    sourceTitle: title,
    sourceUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
  };
}
