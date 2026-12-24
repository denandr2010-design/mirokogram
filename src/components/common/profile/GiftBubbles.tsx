import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import type { ApiSavedStarGift } from '../../../api/types';
import { ApiMediaFormat } from '../../../api/types';

import { requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import { getStickerMediaHash } from '../../../global/helpers';
import buildClassName from '../../../util/buildClassName';
import { preloadImage } from '../../../util/files';
import { fetch } from '../../../util/mediaLoader';
import { getIsPowerSaving } from '../../../plugins/powerSaving';
import { getGiftAttributes } from '../helpers/gifts';
import {
  type BubbleGift, type BubbleStage, createGiftBubbles, type GiftBubbles as Bubbles,
} from './helpers/giftBubbles';

import useFlag from '../../../hooks/useFlag';
import useLastCallback from '../../../hooks/useLastCallback';

import styles from './GiftBubbles.module.scss';

type OwnProps = {
  peerId: string;
  gifts: ApiSavedStarGift[];
  className?: string;
  // Where the avatar and the name are looked for
  headerSelector: string;
  isPaused?: boolean;
  onFail: NoneToVoidFunction;
};

const MAX_PIXEL_RATIO = 3;
const SAVING_PIXEL_RATIO = 2;
const SCENE_PIXEL_RATIO = 2;
const MAX_STEP = 0.05;
const REST_DELAY = 45000;
const REST_TIME = 2.5;
const HIDDEN_SCROLL = 110;
const TAP_DISTANCE = 8;
const TAP_TIME = 500;
const CLICK_DELAY = 400;
const TOUCH_EVENTS = ['pointerdown', 'pointermove', 'touchstart', 'wheel', 'keydown'];

const GiftBubbles = ({
  peerId, gifts, className, headerSelector, isPaused, onFail,
}: OwnProps) => {
  const { openGiftInfoModal } = getActions();

  const rootRef = useRef<HTMLDivElement>();
  const canvasRef = useRef<HTMLCanvasElement>();
  const [images, setImages] = useState<BubbleGift[] | undefined>();
  const [isInView, markInView, unmarkInView] = useFlag();
  // A lost canvas can't be used again, so a new one takes its place
  const [generation, setGeneration] = useState(0);

  const giftsKey = gifts.map(({ gift }) => gift.id).join();

  useEffect(() => {
    let isCancelled = false;
    void Promise.all(gifts.map(loadGift)).then((loaded) => {
      if (isCancelled) return;
      if (loaded.every(Boolean)) setImages(loaded as BubbleGift[]);
      else onFail();
    });
    return () => {
      isCancelled = true;
    };
    // eslint-disable-next-line react-hooks-static-deps/exhaustive-deps
  }, [giftsKey]);

  useEffect(() => {
    const observer = new IntersectionObserver(([{ isIntersecting }]) => {
      if (isIntersecting) markInView();
      else unmarkInView();
    });
    observer.observe(rootRef.current!);
    return () => observer.disconnect();
  }, []);

  const openGift = useLastCallback((index: number) => {
    openGiftInfoModal({ peerId, gift: gifts[index] });
  });

  const bubblesRef = useRef<Bubbles>();

  useEffect(() => {
    if (!images) return undefined;
    const canvas = canvasRef.current!;
    const bubbles = createGiftBubbles(canvas, images);
    if (!bubbles) {
      onFail();
      return undefined;
    }
    bubblesRef.current = bubbles;

    const handleLoss = (e: Event) => {
      e.preventDefault();
      setGeneration((current) => current + 1);
    };
    canvas.addEventListener('webglcontextlost', handleLoss);
    return () => {
      canvas.removeEventListener('webglcontextlost', handleLoss);
      bubblesRef.current = undefined;
      bubbles.destroy();
    };
  }, [generation, images, onFail]);

  useEffect(() => {
    const bubbles = bubblesRef.current;
    const root = rootRef.current!;
    const header = root.closest<HTMLElement>(headerSelector);
    if (!bubbles || !header || !isInView || isPaused) return undefined;

    const scroller = root.closest<HTMLElement>('.mg-hero-scroll');
    const isStill = document.body.classList.contains('no-page-transitions');
    let frame: number | undefined;
    let lastTime: number | undefined;
    let touchedAt = Date.now();
    let speed = 1;
    let isReady = false;
    let isGone = false;

    function measure() {
      requestMeasure(() => {
        const stage = measureStage(root, header!);
        if (!stage || !bubblesRef.current) return;
        const pixelRatio = Math.min(window.devicePixelRatio, getIsPowerSaving() ? SAVING_PIXEL_RATIO : MAX_PIXEL_RATIO);
        requestMutation(() => {
          if (bubblesRef.current !== bubbles) return;
          bubbles!.setStage(stage, pixelRatio);
          isReady = true;
          if (isStill) bubbles!.settle();
          else start();
        });
      });
    }

    function start() {
      if (frame !== undefined || !isReady || isStill || isGone || document.hidden) return;
      lastTime = undefined;
      frame = requestAnimationFrame(tick);
    }

    function stop() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    }

    function tick(now: number) {
      frame = undefined;
      const passed = lastTime === undefined ? 0 : Math.min((now - lastTime) / 1000, MAX_STEP);
      lastTime = now;
      // Nobody looks at a phone that isn't touched for long, so the bubbles slow down and stop
      const isResting = Date.now() - touchedAt > REST_DELAY;
      speed = Math.min(1, Math.max(0, speed + (isResting ? -passed : passed * 2) / REST_TIME));
      bubbles!.advance(passed * speed * speed * (3 - 2 * speed));
      if (speed > 0 || !isResting) frame = requestAnimationFrame(tick);
    }

    function handleTouch() {
      touchedAt = Date.now();
      start();
    }

    function handleScroll() {
      isGone = scroller!.scrollTop > HIDDEN_SCROLL;
      if (isGone) stop();
      else start();
    }

    function handleVisibility() {
      if (document.hidden) stop();
      else start();
    }

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(root);
    header.addEventListener('load', measure, true);
    scroller?.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    TOUCH_EVENTS.forEach((name) => window.addEventListener(name, handleTouch, { passive: true, capture: true }));
    const stopTaps = listenToTaps(root, header, (x, y, isTap) => {
      if (isGone) return false;
      const index = bubbles.getBubbleAt(x, y);
      if (index === undefined) return false;
      if (isTap) openGift(index);
      else bubbles.ripple(index);
      return true;
    });

    return () => {
      stop();
      stopTaps();
      resizeObserver.disconnect();
      header.removeEventListener('load', measure, true);
      scroller?.removeEventListener('scroll', handleScroll);
      document.removeEventListener('visibilitychange', handleVisibility);
      TOUCH_EVENTS.forEach((name) => window.removeEventListener(name, handleTouch, true));
    };
  }, [generation, headerSelector, images, isInView, isPaused, openGift]);

  return (
    <div ref={rootRef} className={buildClassName(styles.root, className)}>
      <canvas key={generation} ref={canvasRef} className={styles.canvas} />
    </div>
  );
};

async function loadGift({ gift }: ApiSavedStarGift): Promise<BubbleGift | undefined> {
  const { model, pattern, backdrop } = getGiftAttributes(gift) || {};
  if (!model || !backdrop) return undefined;
  const [picture, symbol] = await Promise.all([
    loadPicture(getStickerMediaHash(model.sticker, 'preview')),
    pattern ? loadPicture(getStickerMediaHash(pattern.sticker, 'preview')) : Promise.resolve(undefined),
  ]);
  return picture && {
    picture, pattern: symbol, centerColor: backdrop.centerColor, edgeColor: backdrop.edgeColor,
  };
}

async function loadPicture(hash: string) {
  try {
    const url = await fetch(hash, ApiMediaFormat.BlobUrl);
    return url ? await preloadImage(url) : undefined;
  } catch {
    return undefined;
  }
}

// Bubbles take no touches themselves: the page goes on scrolling under them, and the avatar opens beside them
function listenToTaps(
  root: HTMLElement, header: HTMLElement, onTouch: (x: number, y: number, isTap: boolean) => boolean,
) {
  const area = header.closest<HTMLElement>('.mg-hero-scroll') || header;
  let startX = 0;
  let startY = 0;
  let startedAt = 0;
  let tappedAt = 0;

  function getPoint(e: PointerEvent) {
    const { left, top, width } = root.getBoundingClientRect();
    const scale = width / root.offsetWidth || 1;
    return [(e.clientX - left) / scale, (e.clientY - top) / scale] as const;
  }

  function handleDown(e: PointerEvent) {
    startedAt = 0;
    if (!e.isPrimary || e.button) return;
    if (!onTouch(...getPoint(e), false)) return;
    startX = e.clientX;
    startY = e.clientY;
    startedAt = Date.now();
  }

  function handleUp(e: PointerEvent) {
    const isTap = startedAt && Date.now() - startedAt < TAP_TIME
      && Math.hypot(e.clientX - startX, e.clientY - startY) < TAP_DISTANCE;
    startedAt = 0;
    if (isTap && onTouch(...getPoint(e), true)) tappedAt = Date.now();
  }

  function handleClick(e: MouseEvent) {
    if (Date.now() - tappedAt > CLICK_DELAY) return;
    tappedAt = 0;
    e.preventDefault();
    e.stopPropagation();
  }

  area.addEventListener('pointerdown', handleDown, { passive: true });
  area.addEventListener('pointerup', handleUp, { passive: true });
  area.addEventListener('click', handleClick, true);
  return () => {
    area.removeEventListener('pointerdown', handleDown);
    area.removeEventListener('pointerup', handleUp);
    area.removeEventListener('click', handleClick, true);
  };
}

function measureStage(root: HTMLElement, header: HTMLElement): BubbleStage | undefined {
  const { offsetWidth: width, offsetHeight: height } = root;
  const avatar = header.querySelector<HTMLElement>('.Avatar');
  if (!width || !height || !avatar) return undefined;

  // The header may be scaled by a pull or a scroll at this moment
  const rootRect = root.getBoundingClientRect();
  const scale = rootRect.width / width || 1;
  const toLocal = ({
    left, top, width: elementWidth, height: elementHeight,
  }: DOMRect) => ({
    x: (left - rootRect.left) / scale,
    y: (top - rootRect.top) / scale,
    width: elementWidth / scale,
    height: elementHeight / scale,
  });

  const avatarBox = toLocal(avatar.getBoundingClientRect());
  const ring = avatar.querySelector('.story-circle');
  const ringBox = ring ? toLocal(ring.getBoundingClientRect()) : avatarBox;
  const radius = Math.max(avatarBox.width, ringBox.width) / 2;
  return {
    width,
    height,
    avatar: { x: avatarBox.x + avatarBox.width / 2, y: avatarBox.y + avatarBox.height / 2, radius },
    scene: {
      picture: drawScene(avatar, avatarBox, header, toLocal, width, height), x: 0, y: 0, width, height,
    },
  };
}

type Box = { x: number; y: number; width: number; height: number };

function drawScene(
  avatar: HTMLElement, avatarBox: Box, header: HTMLElement, toLocal: (rect: DOMRect) => Box, width: number,
  height: number,
) {
  const canvas = document.createElement('canvas');
  canvas.width = width * SCENE_PIXEL_RATIO;
  canvas.height = height * SCENE_PIXEL_RATIO;
  const context = canvas.getContext('2d')!;
  context.scale(SCENE_PIXEL_RATIO, SCENE_PIXEL_RATIO);

  const image = avatar.querySelector('img');
  if (image?.complete && image.naturalWidth) {
    const { x, y, width: size } = avatarBox;
    context.save();
    context.beginPath();
    context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
    context.clip();
    context.drawImage(image, x, y, size, size);
    context.restore();
  }

  const name = header.querySelector<HTMLElement>('.fullName');
  if (name?.textContent) {
    const { font, color } = getComputedStyle(name);
    const box = toLocal(name.getBoundingClientRect());
    context.font = font;
    // A name with a gradient has a transparent color
    context.fillStyle = /rgba\(.*, 0\)|transparent/.test(color) ? '#fff' : color;
    context.textBaseline = 'middle';
    context.fillText(name.textContent, box.x, box.y + box.height / 2, width);
  }
  return canvas;
}

export default memo(GiftBubbles);
