import { getIsFeatureOn } from './features';

export function getIsSpoilerHidden(media?: { isSpoiler?: boolean }) {
  return Boolean(media?.isSpoiler) && !getAreSpoilersShown();
}

export function getAreSpoilersShown() {
  return getIsFeatureOn('showSpoilers');
}
