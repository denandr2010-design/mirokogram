import { useEffect } from '../../../lib/teact/teact';

import { subscribeToFeatures } from '../../../plugins/features';

import useForceUpdate from '../../../hooks/useForceUpdate';

// Rerenders the component when the optional features change
export default function useFeatures() {
  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToFeatures(forceUpdate), [forceUpdate]);
}
