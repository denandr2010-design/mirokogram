import { getFeatureText, setFeature } from '../features';
import { type Decor, MAX_DECORS, parseDecors } from './look';

const FEATURE_KEY = 'decorList';

export function getOwnDecors() {
  try {
    return parseDecors(JSON.parse(getFeatureText(FEATURE_KEY) || '[]'));
  } catch {
    return [];
  }
}

export function setOwnDecors(decors: Decor[]) {
  setFeature(FEATURE_KEY, JSON.stringify(decors.slice(0, MAX_DECORS)));
  if (decors.length) setFeature('profileLook', true);
}
