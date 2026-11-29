import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { handleSearchRequest } from '../../server/searchHandler';
import { handleShareRequest } from '../../server/shareHandler';
import { memoryStore } from '../../server/store';
import { readLanguageFile } from './languages';

afterEach(cleanup);

/** The share API, running in memory for the whole test run. */
export const testShareStore = memoryStore();

// The app fetches language files from /lang/… (served from public/lang) and
// talks to the share and search APIs (answered by the real handlers).
vi.stubGlobal(
  'fetch',
  vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const language = /\/lang\/([\w.]+)$/.exec(url);
    if (language) return new Response(readLanguageFile(language[1]!));
    if (url.startsWith('/api/search')) {
      return handleSearchRequest(
        new Request(new URL(url, 'http://localhost'), init),
        testShareStore,
      );
    }
    if (url.startsWith('/api/share')) {
      return handleShareRequest(
        new Request(new URL(url, 'http://localhost'), init),
        testShareStore,
      );
    }
    throw new Error(`Unexpected fetch in a test: ${url}`);
  }),
);
