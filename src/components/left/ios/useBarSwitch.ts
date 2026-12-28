import type { ElementRef } from '../../../lib/teact/teact';
import { useLayoutEffect, useRef } from '../../../lib/teact/teact';

import { BAR_HEIGHT, BUTTON_SIZE } from './pillGeometry';

// The bar of the music grows out of the button beside the usual bar: the button stretches into a capsule, and its
// tabs appear one by one. On the way out the capsule shrinks back into the button by its last tab.

const DURATION = 460;
const FADE_DURATION = 180;
const TAB_DELAY = 70;
const RETURN_DELAY = 130;
const EASING = 'cubic-bezier(0.3, 1.25, 0.5, 1)';
const SHIFT = 14;
const BUTTON_RADIUS = 17;

export default function useBarSwitch(
  rootRef: ElementRef<HTMLElement>, width: number, unit: number, isReplaced: boolean, isFromButton?: boolean,
) {
  const wasReplacedRef = useRef(isReplaced);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || wasReplacedRef.current === isReplaced) return;
    wasReplacedRef.current = isReplaced;
    if (document.body.classList.contains('no-page-transitions')) return;

    // The bar that leaves is hidden already, so it is shown for the time of the animation
    const shown = { visibility: 'visible', opacity: 1 };
    root.getAnimations().forEach((animation) => animation.cancel());

    if (!isFromButton) {
      const away = { opacity: 0, translate: `${-SHIFT * unit}px 0`, scale: '0.94', visibility: 'visible' };
      const inPlace = { ...shown, translate: '0 0', scale: '1' };
      root.animate(isReplaced ? [inPlace, away] : [away, inPlace], {
        duration: isReplaced ? FADE_DURATION : DURATION - RETURN_DELAY,
        // Lets the icons of the other bar go first
        delay: isReplaced ? 0 : RETURN_DELAY,
        easing: isReplaced ? 'ease-in' : EASING,
        fill: 'backwards',
      });
      return;
    }

    const button = document.querySelector('.ios-tab-bar [data-compose]')?.getBoundingClientRect();
    const middle = document.documentElement.clientWidth / 2;
    const buttonCenter = button ? button.left + button.width / 2 : middle;
    const small = BUTTON_SIZE * unit;
    const full = width * unit;
    const left = middle - full / 2;
    const glass = root.querySelector<HTMLElement>('[data-glass]')!;
    const stage = root.querySelector<HTMLElement>('[data-stage]')!;
    const tabs = [...root.querySelectorAll<HTMLElement>('[data-tab]')];
    const pressed = {
      width: `${small}px`, top: `${(BAR_HEIGHT - BUTTON_SIZE) / 2 * unit}px`, height: `${small}px`,
      borderRadius: `${BUTTON_RADIUS * unit}px`,
    };
    const stretched = {
      width: `${full}px`, top: '0px', height: `${BAR_HEIGHT * unit}px`, borderRadius: `${BAR_HEIGHT / 2 * unit}px`,
    };
    const options = { duration: DURATION, easing: EASING };

    root.animate([shown, { ...shown, offset: 0.8 }, { ...shown, opacity: isReplaced ? 0 : 1 }], DURATION);
    if (!isReplaced) {
      const from = buttonCenter - small / 2 - left;
      stage.animate([{ transform: `translateX(${from}px)` }, { transform: 'none' }], options);
      glass.animate([pressed, stretched], options);
      tabs.slice(1).forEach((tab, index) => {
        tab.animate([{ opacity: 0, scale: '0.4' }, { opacity: 1, scale: '1' }], {
          duration: DURATION - TAB_DELAY, delay: TAB_DELAY * (index + 1), easing: EASING, fill: 'backwards',
        });
      });
      return;
    }
    const to = buttonCenter + small / 2 - left - full;
    const leaving = stage.animate([{ transform: 'none' }, { transform: `translateX(${to}px)` }], options);
    glass.animate([{ ...stretched, left: '0px' }, { ...pressed, left: `${full - small}px` }], options);
    const gone = [root.querySelector('[data-pill]')!, ...tabs.slice(0, -1)].map((element) => (
      element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_DURATION, fill: 'forwards' })
    ));
    // The next time the bar comes back whole
    leaving.onfinish = () => gone.forEach((animation) => animation.cancel());
    leaving.oncancel = leaving.onfinish;
  }, [isReplaced, isFromButton, rootRef, width, unit]);
}
