import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { embedTitle, handleSharePage, lyricsExcerpt, withMeta } from './sharePage';
import { memoryStore } from './store';

const INDEX = readFileSync(join(process.cwd(), 'index.html'), 'utf8');

/** The content of a meta tag, decoded the way a crawler would read it. */
function meta(html: string, key: string): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (
    doc.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content') ??
    null
  );
}

describe('lyricsExcerpt', () => {
  it('shows the lyrics from the start, skipping headings and blank lines', () => {
    expect(lyricsExcerpt('[Verse 1]\nI took the night train\n\nout of town\n')).toBe(
      'I took the night train\nout of town',
    );
  });

  it('stops after six lines, with an ellipsis', () => {
    const lyrics = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`).join('\n');
    expect(lyricsExcerpt(lyrics)).toBe('line 1\nline 2\nline 3\nline 4\nline 5\nline 6…');
  });

  it('keeps whole lines within the character limit', () => {
    const line = 'x'.repeat(100);
    expect(lyricsExcerpt([line, line, line, line].join('\n'))).toBe(`${line}\n${line}…`);
  });

  it('cuts one very long line at a word', () => {
    const excerpt = lyricsExcerpt('la '.repeat(200));
    expect(excerpt.length).toBeLessThanOrEqual(280);
    expect(excerpt).toMatch(/la…$/);
  });
});

describe('embedTitle', () => {
  it("uses the song's name, or else its first line", () => {
    expect(embedTitle({ title: 'Night Train', lyrics: 'anything' })).toBe('Night Train');
    expect(embedTitle({ title: null, lyrics: '[Intro]\nI took the night train,\nout' })).toBe(
      'I took the night train',
    );
    expect(embedTitle({ title: null, lyrics: '[Intro]' })).toBe('Untitled song');
  });
});

describe('withMeta', () => {
  it("replaces the app's own tags, escaping the song's text", () => {
    const html = withMeta(INDEX, {
      title: '"Hi" <script>alert(1)</script>',
      description: 'one & two\nthree',
      url: 'https://example.com/s/abcdefghij',
      image: 'https://example.com/logo512.png',
    });
    expect(html).not.toContain('<script>alert');
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html.match(/property="og:title"/g)).toHaveLength(1);
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(meta(html, 'og:title')).toBe('"Hi" <script>alert(1)</script>');
    expect(meta(html, 'og:description')).toBe('one & two\nthree');
    expect(meta(html, 'og:url')).toBe('https://example.com/s/abcdefghij');
    // Everything else in the page is untouched.
    expect(html).toContain('<div id="root"></div>');
    expect(html).toContain('rel="manifest"');
  });
});

describe('handleSharePage', () => {
  const load = async () => INDEX;

  it('describes a shared song', async () => {
    const store = memoryStore();
    await store.create(
      'Abcdef1234',
      JSON.stringify({
        title: 'Night Train',
        lyrics: '[Verse]\nI took the night train out of town\nThe city lights were burning down',
        language: 'en_US',
      }),
    );
    const response = await handleSharePage(
      new Request('https://rhymealysis.vercel.app/api/share-page?id=Abcdef1234'),
      store,
      load,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/^text\/html/);
    const html = await response.text();
    expect(meta(html, 'og:title')).toBe('Night Train');
    expect(meta(html, 'og:description')).toBe(
      'I took the night train out of town\nThe city lights were burning down',
    );
    expect(meta(html, 'og:url')).toBe('https://rhymealysis.vercel.app/s/Abcdef1234');
    expect(meta(html, 'og:image')).toBe('https://rhymealysis.vercel.app/logo512.png');
    expect(html).toContain('<title>Night Train · Rhymealysis</title>');
  });

  it('serves the plain app for a link that does not exist', async () => {
    const response = await handleSharePage(
      new Request('https://rhymealysis.vercel.app/s/Missing123'),
      memoryStore(),
      load,
    );
    expect(response.status).toBe(404);
    const html = await response.text();
    expect(meta(html, 'og:title')).toBe('Rhymealysis');
    expect(html).toContain('<div id="root"></div>');
  });

  it('still serves the app when sharing is not set up', async () => {
    const response = await handleSharePage(
      new Request('https://rhymealysis.vercel.app/s/Abcdef1234'),
      null,
      load,
    );
    expect(response.status).toBe(200);
  });
});
