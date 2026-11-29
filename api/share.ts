/** Vercel Function for the share API; see server/shareHandler.ts. */
import { handleShareRequest } from '../server/shareHandler';
import { storeFromEnvironment } from '../server/store';

export default {
  fetch(request: Request) {
    return handleShareRequest(request, storeFromEnvironment());
  },
};
