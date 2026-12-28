import { forceMeasure, forceMutation } from '../lib/fasterdom/fasterdom';
import { IS_NATIVE_APP } from './nativeApp/bridge';

// What holds the field goes up and down together with the keyboard, while the rest stays. Only the look moves: a layout
// on every frame would be too slow, so it changes once, at the end of the way up and at the start of the way down.

const COMPOSER_SELECTOR = '#MiddleColumn .Composer';
const DIALOG_SELECTOR = '.modal-dialog, dialog[open] > div';
const COLUMN_SELECTOR = '#LeftColumn, #RightColumn';
/** Put on a bar at the bottom of a window that makes room for the keyboard by itself */
const BAR_SELECTOR = '[data-keyboard-bar]';
const CHAT_SELECTOR = '#MiddleColumn .messages-layout > .Transition > .Transition_slide-active';
const FOOTER_SELECTOR = ':scope > .middle-column-footer';
const LIST_SELECTOR = ':scope > .MessageList';
const BOTTOM_THRESHOLD = 50;
const HELD_BOTTOM = 150;
const REVEAL_MARGIN = 24;
export const LIFT_DURATION = IS_NATIVE_APP ? 260 : 380;
const EASING = IS_NATIVE_APP ? 'cubic-bezier(0.2, 0, 0, 1)' : 'cubic-bezier(0.38, 0.7, 0.125, 1)';

type Holder = {
  moved: HTMLElement;
  // Shows how far the layout has shifted
  measured: HTMLElement;
  // To be kept at its end
  list?: HTMLElement;
  // Its way isn't known beforehand
  isCentered?: boolean;
};

let lifted: Holder | undefined;
let holder: Holder | undefined;
let heldField: Element | undefined;
let animation: Animation | undefined;

/** Remembers what moves with the field, and tells whether anything does */
export function chooseHolder(field: Element | null) {
  holder = field && !document.body.classList.contains('no-page-transitions') ? findHolder(field) : undefined;
  heldField = holder && field ? field : undefined;
  return Boolean(holder);
}

export function getIsRaised() {
  return Boolean(lifted);
}

/** Everything around the field that gives way to the keyboard by itself, so the page needs no pushing */
export function findKeyboardArea(field: Element) {
  if (field.closest(COMPOSER_SELECTOR)) return document.querySelector<HTMLElement>(CHAT_SELECTOR) || undefined;
  const bar = field.closest(BAR_SELECTOR);
  return bar?.closest<HTMLElement>('[role="dialog"]')
    || field.closest<HTMLElement>(`${DIALOG_SELECTOR}, ${COLUMN_SELECTOR}`) || undefined;
}

/**
 * To be called right before the focus. iOS pushes the page up until the field is in the middle of what the keyboard
 * leaves, and it looks at the place of the field only at this moment. For a field near the top there is nothing to push.
 * Nothing of it gets painted: the returned function is to be called before the next frame
 */
export function holdNearTop(area: HTMLElement, field: HTMLElement) {
  const { translate, transition } = area.style;
  const shift = HELD_BOTTOM - field.getBoundingClientRect().bottom;
  if (shift >= 0) return () => undefined;

  const place = (newTranslate: string) => {
    forceMutation(() => {
      // With a transition it would only start to move
      area.style.transition = 'none';
      area.style.translate = newTranslate;
    }, area);
    area.getBoundingClientRect();
    forceMutation(() => {
      area.style.transition = transition;
    }, area);
  };
  place(`0 ${shift}px`);
  return () => place(translate);
}

export function raise(distance: number) {
  if (!holder || holder.isCentered) return;
  lifted = holder;
  move(lifted.moved, 0, -distance, true);
}

/** The keyboard hasn't come */
export function putBack() {
  if (!lifted) return;
  const { moved } = lifted;
  lifted = undefined;
  const shift = Number.parseFloat(getComputedStyle(moved).translate.split(' ')[1]) || 0;
  move(moved, shift, 0);
}

/** Changes the layout under what has been raised, to be called from a mutation */
export function settle(applyLayout: NoneToVoidFunction) {
  if (!lifted) {
    if (holder?.isCentered) slide(holder, applyLayout);
    else applyLayout();
    return;
  }
  const { list } = lifted;
  lifted = undefined;
  applyLayout();
  animation?.cancel();
  animation = undefined;
  if (list) list.scrollTop = forceMeasure(() => list.scrollHeight);
}

/** Changes the layout and lets everything come down to it, to be called from a mutation */
export function lower(applyLayout: NoneToVoidFunction) {
  // The user could have scrolled since the keyboard came
  const current = heldField?.isConnected
    ? forceMeasure(() => findHolder(heldField!)) as Holder | undefined
    : undefined;
  holder = undefined;
  heldField = undefined;
  if (current) slide(current, applyLayout);
  else applyLayout();
}

function slide({ moved, measured }: Holder, applyLayout: NoneToVoidFunction) {
  const oldTop = forceMeasure(() => measured.getBoundingClientRect().top) as number;
  applyLayout();
  const shift = oldTop - (forceMeasure(() => measured.getBoundingClientRect().top) as number);
  if (shift) move(moved, shift, 0);
}

/** A long page or window could have left the field under the keyboard */
export function revealField(field: Element) {
  let scroller = field.parentElement;
  while (scroller && !(scroller.scrollHeight > scroller.clientHeight + 1
    && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
  if (!scroller || scroller.classList.contains('input-scroller')) return;
  const fieldRect = field.getBoundingClientRect();
  const scrollerRect = scroller.getBoundingClientRect();
  const hiddenHeight = fieldRect.bottom + REVEAL_MARGIN - scrollerRect.bottom;
  if (hiddenHeight > 0) {
    scroller.scrollBy({ top: Math.min(hiddenHeight, fieldRect.top - scrollerRect.top), behavior: 'smooth' });
  }
}

function findHolder(field: Element): Holder | undefined {
  const bar = field.closest<HTMLElement>(BAR_SELECTOR);
  if (bar) return { moved: bar, measured: bar };
  const dialog = field.closest<HTMLElement>(DIALOG_SELECTOR);
  if (dialog) return { moved: dialog, measured: dialog, isCentered: true };
  if (!field.closest(COMPOSER_SELECTOR)) return undefined;

  const root = document.querySelector<HTMLElement>(CHAT_SELECTOR);
  const footer = root?.querySelector<HTMLElement>(FOOTER_SELECTOR);
  if (!root || !footer) return undefined;
  const list = root.querySelector<HTMLElement>(LIST_SELECTOR);
  // Someone who reads older messages keeps them in place, and only the field moves over them
  const isAtBottom = Boolean(list && list.scrollHeight - list.scrollTop - list.clientHeight <= BOTTOM_THRESHOLD);
  return isAtBottom ? { moved: root, measured: footer, list: list! } : { moved: footer, measured: footer };
}

function move(element: HTMLElement, from: number, to: number, isKept?: boolean) {
  animation?.cancel();
  animation = element.animate([{ translate: `0 ${from}px` }, { translate: `0 ${to}px` }], {
    duration: LIFT_DURATION, easing: EASING, fill: isKept ? 'forwards' : 'none',
  });
}
