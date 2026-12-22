import type { AnimationLevel } from '../types';

import { ANIMATION_LEVEL_MED, ANIMATION_LEVEL_MIN } from '../config.ts';
import { IS_ANDROID, IS_IOS } from './browser/windowEnvironment.ts';

export function resolveTransitionName(
  name: 'slideOptimized' | 'slide' | 'layers',
  animationLevel: AnimationLevel,
  isDisabled = false,
  isRtl = false,
) {
  if (isDisabled || animationLevel === ANIMATION_LEVEL_MIN) return 'none';

  // The iPhone look slides its screens on the middle level too, see `src/plugins/features.ts`
  if (animationLevel === ANIMATION_LEVEL_MED && !document.body.classList.contains('mg-screenSlide')) return 'slideFade';
  if (document.body.classList.contains('mg-screenFade')) return 'slideFade';

  return name === 'slideOptimized' ? (
    isRtl ? 'slideOptimizedRtl' : 'slideOptimized'
  ) : name === 'slide' ? (
    isRtl ? 'slideRtl' : 'slide'
  ) : (
    IS_ANDROID ? 'slideFade' : IS_IOS ? 'slideLayers' : 'pushSlide'
  );
}
