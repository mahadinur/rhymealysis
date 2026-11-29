/** Vercel Function for the share API; see server/shareHandler.ts. */
import { handleShareRequest } from '../server/shareHandler.js';
import { storeFromEnvironment } from '../server/store.js';

export default {
  fetch(request: Request) {
    return handleShareRequest(request, storeFromEnvironment());
  },
};
