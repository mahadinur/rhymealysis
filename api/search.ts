// Vercel Function: the title search for shared songs (see server/searchHandler.ts).
import { handleSearchRequest } from '../server/searchHandler.js';
import { storeFromEnvironment } from '../server/store.js';

export default {
  fetch(request: Request) {
    return handleSearchRequest(request, storeFromEnvironment());
  },
};
