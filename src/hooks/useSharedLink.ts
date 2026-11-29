import { useEffect, useEffectEvent } from 'react';
import { fetchShare } from '../lib/shareApi';
import { shareIdFromPath, type SharedSong } from '../lib/shares';

/**
 * If the page was opened from a share link (/s/<id>), loads that song, hands
 * it to `onOpen`, and tidies the address back to "/".
 */
export function useSharedLink(
  onOpen: (shareId: string, song: SharedSong) => void,
  onError: (message: string) => void,
) {
  const open = useEffectEvent(onOpen);
  const fail = useEffectEvent(onError);

  useEffect(() => {
    const shareId = shareIdFromPath(window.location.pathname);
    if (!shareId) return;
    let cancelled = false;
    fetchShare(shareId).then(
      (song) => {
        if (cancelled) return;
        open(shareId, song);
        window.history.replaceState(null, '', '/');
      },
      (error: unknown) => {
        if (cancelled) return;
        fail(error instanceof Error ? error.message : String(error));
        window.history.replaceState(null, '', '/');
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
}
