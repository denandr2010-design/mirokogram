import { useEffect } from '../../../lib/teact/teact';

import { getState, subscribe } from '../../../util/audioPlayback/playbackController';

import useForceUpdate from '../../../hooks/useForceUpdate';

export default function usePlayback(isDisabled?: boolean) {
  const forceUpdate = useForceUpdate();

  useEffect(() => (isDisabled ? undefined : subscribe(forceUpdate)), [isDisabled, forceUpdate]);

  return getState();
}
