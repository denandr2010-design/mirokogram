import { getActions } from '../global';

import { SettingsScreens } from '../types';

import { createSignal } from '../util/signals';
import { FEATURE_PAGES, type FeaturePageKey } from './features';

const [getFeaturePageKey, setFeaturePageKey] = createSignal<FeaturePageKey>('look');

export { getFeaturePageKey };

export function getFeaturePage(pageKey: FeaturePageKey) {
  return FEATURE_PAGES.find(({ key }) => key === pageKey)!;
}

export function openFeaturePage(key: FeaturePageKey) {
  setFeaturePageKey(key);
  getActions().openSettingsScreen({ screen: SettingsScreens.FeaturesPage });
}
