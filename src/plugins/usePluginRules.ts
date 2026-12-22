import { useEffect } from '../lib/teact/teact';

import { subscribeToPluginRules } from './pluginRules';

import useForceUpdate from '../hooks/useForceUpdate';

export default function usePluginRules() {
  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToPluginRules(forceUpdate), [forceUpdate]);
}
