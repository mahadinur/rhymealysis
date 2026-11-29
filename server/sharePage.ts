/**
 * The page behind a share link (/s/<id>, rewritten to api/share-page.ts on
 * Vercel): the app's own index.html, with Open Graph tags describing the song
 * so Discord, iMessage, Slack, X and the like show a preview card. Crawlers
 * don't run JavaScript, so these tags have to be in the HTML itself.
 */
import { SHARE_ID_PATTERN, shareIdFromPath, type SharedSong } from '../src/lib/shares.js';
import type { ShareStore } from './store.js';

const SITE_NAME = 'Rhymealysis';
const DEFAULT_DESCRIPTION = 'Free colour-coded rhyme analysis for lyrics and poetry.';

/** How much of the lyrics a preview shows. Discord cuts descriptions off at about 350 characters. */
export const EXCERPT_MAX_LINES = 6;
export const EXCERPT_MAX_CHARS = 280;

const SECTION_HEADING = /^\s*\[[^\]]*\]\s*$/;

/** Lyric lines worth showing: no blank lines or [Chorus]-style headings. */
function lyricLines(lyrics: string): string[] {
  return lyrics
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !SECTION_HEADING.test(line));
}

/** The song's name: its own, or its first line, as the app names tabs. */
export function embedTitle(song: Pick<SharedSong, 'title' | 'lyrics'>): string {
  if (song.title?.trim()) return song.title.trim();
  const first = lyricLines(song.lyrics)[0]?.replace(/[,.;:!?]+$/, '');
  if (!first) return 'Untitled song';
  return first.length > 60 ? `${first.slice(0, 59).trimEnd()}…` : first;
}

/** The lyrics from the start, whole lines only, up to the limits above; "…" if there's more. */
export function lyricsExcerpt(lyrics: string): string {
  const lines = lyricLines(lyrics);
  const kept: string[] = [];
  let length = 0;
  for (const line of lines) {
    const added = (kept.length ? 1 : 0) + line.length;
    if (kept.length === EXCERPT_MAX_LINES || length + added > EXCERPT_MAX_CHARS) break;
    kept.push(line);
    length += added;
  }
  if (!kept.length && lines.length) {
    // Even the first line is too long: cut it at a word.
    const cut = lines[0]!.slice(0, EXCERPT_MAX_CHARS - 1);
    const space = cut.lastIndexOf(' ');
    return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
  }
  const excerpt = kept.join('\n');
  return kept.length < lines.length ? `${excerpt}…` : excerpt;
}

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '&#10;');

export interface PageMeta {
  title: string;
  description: string;
  /** Absolute URL of the page. */
  url: string;
  /** Absolute URL of the preview image. */
  image: string;
}

/** The <title>, description, Open Graph and Twitter card tags for a page. */
export function metaTags({ title, description, url, image }: PageMeta): string {
  const tags: [string, string, string][] = [
    ['name', 'description', description],
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', SITE_NAME],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:url', url],
    ['property', 'og:image', image],
    ['property', 'og:image:width', '512'],
    ['property', 'og:image:height', '512'],
    ['property', 'og:image:alt', `${SITE_NAME} logo`],
    ['name', 'twitter:card', 'summary'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', image],
  ];
  return [
    `<title>${escapeHtml(title === SITE_NAME ? title : `${title} · ${SITE_NAME}`)}</title>`,
    ...tags.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`),
  ].join('\n    ');
}

/** index.html with its own title, description and preview tags replaced by these. */
export function withMeta(html: string, meta: PageMeta): string {
  const stripped = html
    .replace(/[ \t]*<title>[\s\S]*?<\/title>\s*\n?/i, '')
    .replace(
      /[ \t]*<meta\s+(?:name|property)="(?:description|og:[^"]*|twitter:[^"]*)"[^>]*>\s*\n?/gi,
      '',
    );
  return stripped.replace(/(\s*)<\/head>/i, `\n    ${metaTags(meta)}$1</head>`);
}

/** The page for a share link: the app, with tags describing the song when it exists. */
export async function handleSharePage(
  request: Request,
  store: ShareStore | null,
  loadIndex: () => Promise<string>,
): Promise<Response> {
  const url = new URL(request.url);
  const id = url.searchParams.get('id') ?? shareIdFromPath(url.pathname) ?? '';
  const origin = url.origin;
  const html = await loadIndex();

  let song: SharedSong | null = null;
  if (store && SHARE_ID_PATTERN.test(id)) {
    try {
      const value = await store.get(id);
      if (value !== null) song = JSON.parse(value) as SharedSong;
    } catch (cause) {
      // Still serve the app: it will show its own error.
      console.error('Share page error:', cause);
    }
  }

  const page = (body: string, status: number, cache: string) =>
    new Response(body, {
      status,
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache },
    });

  if (!song) {
    const notFound = withMeta(html, {
      title: SITE_NAME,
      description: DEFAULT_DESCRIPTION,
      url: `${origin}/`,
      image: `${origin}/logo512.png`,
    });
    return page(notFound, store ? 404 : 200, 'no-store');
  }

  const meta: PageMeta = {
    title: embedTitle(song),
    description: lyricsExcerpt(song.lyrics) || DEFAULT_DESCRIPTION,
    url: `${origin}/s/${id}`,
    image: `${origin}/logo512.png`,
  };
  // Shares never change; let the CDN keep the page (it's cleared on each deploy).
  return page(withMeta(html, meta), 200, 'public, max-age=0, s-maxage=86400');
}
