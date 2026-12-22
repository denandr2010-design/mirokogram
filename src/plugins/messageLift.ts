import { addExtraClass, removeExtraClass } from '../lib/teact/teact-dom';

import { requestForcedReflow, requestMutation } from '../lib/fasterdom/fasterdom';

// Held down, a message gets the reactions above and the menu under it. The rest of the screen is blurred, and the message
// stays in its place, moving only as far as the menu needs, or, if the user prefers, rises to the middle. It can't leave
// its list, so a copy of it flies while the original is hidden.

const GAP = 8;
const SIDE_MARGIN = 8;
const BOTTOM_MARGIN = 28;
const MIN_MESSAGE_HEIGHT = 120;
const CUT_RADIUS = 18;
const DURATION = 340;
const EASING = 'cubic-bezier(0.32, 0.9, 0.3, 1)';
const DROPPED_PARTS = '.ContextMenuContainer, .Avatar, .message-action-buttons, .quick-reaction';

export function findLiftableMessage(messageId: number) {
  return document.getElementById(`message-${messageId}`)?.closest<HTMLElement>('.Message')
    || document.getElementById(`album-media-message-${messageId}`)?.closest<HTMLElement>('.Message') || undefined;
}

export function liftMessage(message: HTMLElement, bubble: HTMLElement, isCentered: boolean, isBlurred: boolean) {
  const stage = document.createElement('div');
  stage.className = ['mg-lift', isCentered && 'mg-lift-dark', isBlurred && 'mg-lift-blur'].filter(Boolean).join(' ');
  let isReleased = false;
  let shell: HTMLElement | undefined;

  requestForcedReflow(() => {
    const content = message.querySelector<HTMLElement>('.message-content')!;
    const container = bubble.parentElement!;
    const reactions = bubble.querySelector<HTMLElement>('.ReactionSelector');
    const reactionBar = bubble.querySelector<HTMLElement>('.ReactionSelector__items-wrapper');
    const items = bubble.querySelector<HTMLElement>('.MessageContextMenu_items')!;
    const actions = bubble.querySelector<HTMLElement>('.MessageContextMenu_actions');
    const header = document.querySelector<HTMLElement>('.MiddleHeader');
    const messageRect = message.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = document.body;
    const isOwn = message.classList.contains('own');

    const top = (header ? parseFloat(getComputedStyle(header).top) || 0 : 0) + GAP;
    const reactionsHeight = reactionBar ? reactionBar.offsetHeight + GAP : 0;
    const available = height - top - BOTTOM_MARGIN - reactionsHeight - GAP;
    const actionsHeight = actions ? actions.offsetHeight + (items.offsetHeight ? GAP : 0) : 0;
    const maxMenuHeight = available - Math.min(contentRect.height, MIN_MESSAGE_HEIGHT);
    const menuHeight = Math.min(items.scrollHeight + actionsHeight, maxMenuHeight);
    const shownHeight = Math.min(contentRect.height, available - menuHeight);
    const freeHeight = available - menuHeight - shownHeight;
    const minTop = top + reactionsHeight;
    const messageTop = isCentered ? minTop + freeHeight / 2
      : Math.max(minTop, Math.min(contentRect.top, minTop + freeHeight));

    const menuWidth = bubble.offsetWidth;
    const menuLeft = Math.max(SIDE_MARGIN, Math.min(
      isOwn ? contentRect.right - menuWidth : contentRect.left, width - menuWidth - SIDE_MARGIN,
    ));
    const barWidth = reactionBar?.offsetWidth || 0;
    const barLeft = Math.max(SIDE_MARGIN, Math.min(
      isOwn ? contentRect.right - barWidth : contentRect.left, width - barWidth - SIDE_MARGIN,
    ));

    shell = buildCopy(message);
    const offsetInRow = contentRect.top - messageRect.top;
    const cut = contentRect.height - shownHeight;
    const hidden = messageRect.height - offsetInRow - shownHeight;
    const shift = messageTop - contentRect.top;
    const cutLeft = contentRect.left - messageRect.left;
    const cutRight = messageRect.right - contentRect.right;

    return () => {
      if (isReleased) return;
      Object.assign(shell!.style, {
        left: `${messageRect.left}px`,
        top: `${messageTop - offsetInRow}px`,
        width: `${messageRect.width}px`,
        height: `${messageRect.height}px`,
        clipPath: cut > 1
          ? `inset(-50px ${cutRight}px ${hidden}px ${cutLeft}px round 0 0 ${CUT_RADIUS}px ${CUT_RADIUS}px)` : '',
      });
      const copiedContent = shell!.querySelector<HTMLElement>('.message-content')!;
      copiedContent.style.width = `${contentRect.width}px`;
      copiedContent.style.maxWidth = 'none';
      stage.append(shell!);
      document.getElementById('MiddleColumn')?.append(stage);
      addExtraClass(message, 'mg-lifted');

      container.style.cssText = `left: ${menuLeft}px; top: ${messageTop + shownHeight + GAP}px`;
      bubble.style.transformOrigin = isOwn ? '100% 0' : '0 0';
      items.style.maxHeight = `${menuHeight - actionsHeight}px`;
      if (reactions) {
        reactions.style.cssText = `left: ${barLeft - menuLeft}px; top: ${-shownHeight - GAP * 2}px`;
      }

      // Outside its list the row may have other margins
      requestForcedReflow(() => {
        const inset = contentRect.left - copiedContent.getBoundingClientRect().left;
        return () => {
          if (Math.abs(inset) > 0.5) shell!.style.left = `${messageRect.left + inset}px`;
        };
      });

      if (!getHasMotion()) return;
      shell!.animate([{ transform: `translateY(${-shift}px)` }, { transform: 'none' }], {
        duration: DURATION, easing: EASING,
      });
    };
  });

  return () => {
    if (isReleased) return;
    isReleased = true;
    const finish = () => requestMutation(() => {
      stage.remove();
      removeExtraClass(message, 'mg-lifted');
    });
    if (!shell || !stage.isConnected || !getHasMotion()) {
      finish();
      return;
    }
    requestForcedReflow(() => {
      const from = shell!.getBoundingClientRect().top;
      const to = message.getBoundingClientRect().top;
      return () => {
        stage.classList.add('mg-lift-closing');
        const isGone = !message.isConnected;
        const animation = shell!.animate(isGone ? [{ opacity: 1 }, { opacity: 0 }]
          : [{ transform: 'none' }, { transform: `translateY(${to - from}px)` }], {
          duration: DURATION * 0.75, easing: EASING, fill: 'forwards',
        });
        animation.onfinish = finish;
        animation.oncancel = finish;
      };
    });
  };
}

function buildCopy(message: HTMLElement) {
  const copy = message.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(DROPPED_PARTS).forEach((element) => element.remove());
  copyPixels(message, copy);
  copy.removeAttribute('id');
  copy.querySelectorAll('[id]').forEach((element) => {
    // Gradients and masks inside a picture refer to each other by id
    if (!element.closest('svg')) element.removeAttribute('id');
  });
  copy.classList.remove('has-menu-open', 'focused', 'is-just-added');
  copy.classList.add('mg-lift-copy');
  return copy;
}

// A copied canvas is blank and a copied video starts from the beginning
function copyPixels(source: HTMLElement, copy: HTMLElement) {
  const sources = source.querySelectorAll<HTMLCanvasElement | HTMLVideoElement>('canvas, video');
  const copies = copy.querySelectorAll<HTMLElement>('canvas, video');
  if (sources.length !== copies.length) return;
  sources.forEach((element, index) => {
    const isVideo = element instanceof HTMLVideoElement;
    const canvas = document.createElement('canvas');
    canvas.width = isVideo ? element.videoWidth : element.width;
    canvas.height = isVideo ? element.videoHeight : element.height;
    canvas.className = copies[index].className;
    canvas.style.cssText = copies[index].style.cssText;
    try {
      if (canvas.width && canvas.height) canvas.getContext('2d')!.drawImage(element, 0, 0);
    } catch {
      // Without its picture the message is still readable
    }
    copies[index].replaceWith(canvas);
  });
}

function getHasMotion() {
  return !document.body.classList.contains('no-context-menu-animations');
}
