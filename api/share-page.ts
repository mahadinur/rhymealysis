// Vercel Function: the page behind a share link, with preview tags (see server/sharePage.ts).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { handleSharePage } from '../server/sharePage.js';
import { storeFromEnvironment } from '../server/store.js';

let index: string | undefined;

/** The built app's index.html: bundled with this function (vercel.json), else fetched. */
async function loadIndex(origin: string): Promise<string> {
  if (index !== undefined) return index;
  try {
    index = await readFile(join(process.cwd(), 'dist', 'index.html'), 'utf8');
  } catch {
    const response = await fetch(`${origin}/index.html`);
    if (!response.ok) throw new Error(`Couldn't load index.html: ${response.status}`);
    index = await response.text();
  }
  return index;
}

export default {
  fetch(request: Request) {
    return handleSharePage(request, storeFromEnvironment(), () =>
      loadIndex(new URL(request.url).origin),
    );
  },
};
