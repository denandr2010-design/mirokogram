import { requestMutation } from '../lib/fasterdom/fasterdom';
import { IS_MOBILE } from '../util/browser/windowEnvironment';
import { setWeatherScrolling } from './weather/weather';
import { noteScroll } from './speedStats';

// Safari redraws everything that is blurred or moves over a chat on each step of its scrolling, and messages wait for
// that. While a list is being scrolled, the snow stands still and the edges of the chat are only shaded.

const END_DELAY = 220;
const CALMED_ELEMENTS = '.messages-layout, .middle-column-footer';

let isScrolling = false;
let endTimer: number | undefined;

export function initCalmScroll() {
  document.addEventListener('scroll', handleScroll, { passive: true, capture: true });
}

/** Work that can wait should wait for the end of it */
export function getIsScrolling() {
  return isScrolling;
}

function handleScroll() {
  window.clearTimeout(endTimer);
  endTimer = window.setTimeout(() => mark(false), END_DELAY);
  if (!isScrolling) mark(true);
}

function mark(newIsScrolling: boolean) {
  isScrolling = newIsScrolling;
  noteScroll(isScrolling);
  setWeatherScrolling(isScrolling);
  if (!IS_MOBILE) return;
  // Set on the very elements that change, so that nothing else has to be restyled
  requestMutation(() => {
    [document.body, ...document.querySelectorAll(CALMED_ELEMENTS)].forEach((element) => {
      element.toggleAttribute('data-calm', isScrolling);
    });
  });
}
