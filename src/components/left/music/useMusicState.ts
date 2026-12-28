import { useEffect } from '../../../lib/teact/teact';

import { loadLikes, subscribeToLikes } from '../../../plugins/music/likes';
import { loadTaste, subscribeToTaste } from '../../../plugins/music/taste';
import { subscribeToWave } from '../../../plugins/music/wave';

import useForceUpdate from '../../../hooks/useForceUpdate';

/** Draws the component anew when the hearts, the taste or the wave change */
export default function useMusicState() {
  const forceUpdate = useForceUpdate();

  useEffect(() => {
    void Promise.all([loadLikes(), loadTaste()]).then(forceUpdate);
    const unsubscribers = [subscribeToLikes(forceUpdate), subscribeToTaste(forceUpdate), subscribeToWave(forceUpdate)];
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [forceUpdate]);
}
