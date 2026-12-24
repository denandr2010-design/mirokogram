import { useEffect } from '@teact';

import { IS_MOBILE } from '../../util/browser/windowEnvironment';
import { createSignal } from '../../util/signals';
import useLastCallback from '../useLastCallback';

// A window on a phone may have no focus while it is on the screen, and GIFs would stand still in it
const [getIsInBackgroundLocal, setIsInBackground] = createSignal(IS_MOBILE ? document.hidden : !document.hasFocus());
export const getIsInBackground = getIsInBackgroundLocal;

function handleBlur() {
  setIsInBackground(true);
}

function handleFocus() {
  setIsInBackground(false);
}

if (IS_MOBILE) {
  document.addEventListener('visibilitychange', () => setIsInBackground(document.hidden));
} else {
  window.addEventListener('blur', handleBlur);
  window.addEventListener('focus', handleFocus);
}

export default function useBackgroundMode(
  onBlur?: AnyToVoidFunction,
  onFocus?: AnyToVoidFunction,
  isDisabled = false,
) {
  const lastOnBlur = useLastCallback(onBlur);
  const lastOnFocus = useLastCallback(onFocus);

  useEffect(() => {
    if (isDisabled) {
      return undefined;
    }

    if (getIsInBackground()) {
      lastOnBlur();
    }

    return getIsInBackground.subscribe(() => {
      if (getIsInBackground()) {
        lastOnBlur();
      } else {
        lastOnFocus();
      }
    });
  }, [isDisabled, lastOnBlur, lastOnFocus]);
}

export function isBackgroundModeActive() {
  return getIsInBackground();
}
