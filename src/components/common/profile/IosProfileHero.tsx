import type { TeactNode } from '../../../lib/teact/teact';
import {
  memo, useEffect, useLayoutEffect, useRef,
} from '../../../lib/teact/teact';
import { addExtraClass, removeExtraClass } from '../../../lib/teact/teact-dom';

import { requestForcedReflow, requestMeasure, requestMutation } from '../../../lib/fasterdom/fasterdom';
import buildClassName from '../../../util/buildClassName';

import useLastCallback from '../../../hooks/useLastCallback';

import LookSound from './LookSound';
import LookVideo from './LookVideo';

import styles from './IosProfileHero.module.scss';

// The profile header of the iOS app. The scroll of the page drives it without scripts: the avatar shrinks and melts
// into the Dynamic Island while the name moves up to the buttons. Pulled down at the very top, the avatar opens into a
// photo as wide as the screen.

type OwnProps = {
  // Whose banner is shown, when it isn't the user's own
  lookUserId?: string;
  isExpanded?: boolean;
  canExpand?: boolean;
  isTall?: boolean;
  isPlain?: boolean;
  hasSound?: boolean;
  className?: string;
  style?: string;
  background?: TeactNode;
  gifts?: TeactNode;
  avatar: TeactNode;
  photo?: TeactNode;
  dashes?: TeactNode;
  title: TeactNode;
  subtitle?: TeactNode;
  extra?: TeactNode;
  onExpand?: NoneToVoidFunction;
  onCollapse?: NoneToVoidFunction;
  onPrevious: NoneToVoidFunction;
  onNext: NoneToVoidFunction;
};

type Move = { translate?: string; scale?: string };

const COLLAPSE_DISTANCE = 184;
const EXPAND_PULL = 62;
const MAX_PULL = 130;
const COLLAPSE_DRAG = 24;
const SWIPE_DISTANCE = 40;
const DIRECTION_SLOP = 6;
const SNAP_DELAY = 140;
const DURATION = 420;
const EASING = 'cubic-bezier(0.32, 0.72, 0, 1)';
const NAME_MARGIN = 16;
const NAME_BOTTOM = 54;
const SUBTITLE_BOTTOM = 27;

const IosProfileHero = ({
  lookUserId, isExpanded, canExpand, isTall, isPlain, hasSound, className, style, background, gifts, avatar, photo,
  dashes, title, subtitle, extra,
  onExpand, onCollapse, onPrevious, onNext,
}: OwnProps) => {
  const rootRef = useRef<HTMLDivElement>();
  const spacerRef = useRef<HTMLDivElement>();
  const backgroundRef = useRef<HTMLDivElement>();
  const giftsRef = useRef<HTMLDivElement>();
  const avatarRef = useRef<HTMLDivElement>();
  const photoRef = useRef<HTMLDivElement>();
  const shapeRef = useRef<HTMLDivElement>();
  const textRef = useRef<HTMLDivElement>();
  const titleRef = useRef<HTMLDivElement>();
  const subtitleRef = useRef<HTMLDivElement>();
  const videoRef = useRef<HTMLVideoElement>();
  const pullRef = useRef(0);
  const wasExpandedRef = useRef(false);
  const restHeightRef = useRef(0);

  // Everything on the page below the header
  function getContent() {
    const content: HTMLElement[] = [];
    let level: HTMLElement | null = spacerRef.current!;
    while (level && !level.classList.contains('mg-hero-scroll')) {
      let sibling = level.nextElementSibling;
      while (sibling) {
        if (sibling instanceof HTMLElement && !sibling.classList.contains('FloatingActionButton')) {
          content.push(sibling);
        }
        sibling = sibling.nextElementSibling;
      }
      level = level.parentElement;
    }
    return content;
  }

  const applyPull = useLastCallback((pull: number) => {
    pullRef.current = pull;
    const height = spacerRef.current!.offsetHeight;
    const content = getContent();
    requestMutation(() => {
      const shift = pull ? `0 ${pull}px` : '';
      content.forEach((element) => {
        element.style.translate = shift;
      });
      textRef.current!.style.translate = shift;
      backgroundRef.current!.style.scale = pull ? String((height + pull) / restHeightRef.current) : '';
      if (isExpanded) {
        if (photoRef.current) {
          photoRef.current.style.translate = pull ? `0 ${pull / 2}px` : '';
          photoRef.current.style.scale = pull ? String(1 + pull / height) : '';
        }
      } else {
        [avatarRef.current, giftsRef.current].forEach((element) => {
          if (!element) return;
          element.style.translate = pull ? `0 ${pull / 2}px` : '';
          element.style.scale = pull ? String(1 + pull / 160) : '';
        });
      }
    });
  });

  const springBack = useLastCallback(() => {
    const pull = pullRef.current;
    if (!pull) return;
    const moved = [
      ...getContent(), textRef.current!, backgroundRef.current!, avatarRef.current!, photoRef.current,
      giftsRef.current,
    ].filter(Boolean);
    const from = moved.map(({ style: { translate, scale } }) => ({
      translate: translate || '0 0', scale: scale || '1',
    }));
    applyPull(0);
    requestMutation(() => {
      const height = spacerRef.current!.offsetHeight;
      moved.forEach((element, index) => {
        const scale = element === backgroundRef.current ? String(height / restHeightRef.current) : '1';
        if (element === backgroundRef.current && isExpanded) element.style.scale = scale;
        glide(element, from[index], { translate: '0 0', scale });
      });
    });
  });

  const handleExpand = useLastCallback(() => {
    if (canExpand && !isExpanded) onExpand?.();
  });

  useLayoutEffect(() => {
    if (!restHeightRef.current) restHeightRef.current = spacerRef.current!.offsetHeight;
    if (wasExpandedRef.current === Boolean(isExpanded)) return;
    wasExpandedRef.current = Boolean(isExpanded);

    const pull = pullRef.current;
    pullRef.current = 0;

    requestForcedReflow(() => {
      const root = rootRef.current!;
      const height = spacerRef.current!.offsetHeight;
      const restHeight = restHeightRef.current;
      const photoHeight = photoRef.current?.offsetHeight || height;
      const content = getContent();
      const avatarBox = avatarRef.current!.parentElement!;
      const avatarSize = avatarBox.offsetHeight;
      const avatarCenter = avatarBox.offsetTop + avatarSize / 2;
      const small = {
        translate: `0 ${avatarCenter - photoHeight / 2 + pull / 2}px`,
        scale: String(avatarSize * (1 + pull / 160) / photoHeight),
      };
      const [titleShift, subtitleShift] = [
        [titleRef.current!, NAME_BOTTOM], [subtitleRef.current!, SUBTITLE_BOTTOM],
      ].map(([line, bottom]) => {
        const element = line as HTMLElement;
        const inner = element.firstElementChild as HTMLElement | null;
        const box = element.parentElement!;
        const y = height - (bottom as number) - (box.offsetTop + element.offsetTop + element.offsetHeight / 2);
        return `${NAME_MARGIN - (inner?.offsetLeft || 0)}px ${y}px`;
      });

      return () => {
        [textRef.current, avatarRef.current, giftsRef.current].forEach((element) => {
          if (!element) return;
          element.style.translate = '';
          element.style.scale = '';
        });
        content.forEach((element) => {
          element.style.translate = '';
          glide(element, {
            translate: `0 ${isExpanded ? restHeight + pull - height : photoHeight + pull - restHeight}px`,
          }, { translate: '0 0' });
        });

        const backgroundScale = String(height / restHeight);
        backgroundRef.current!.style.scale = isExpanded ? backgroundScale : '';
        glide(backgroundRef.current!, {
          scale: String((isExpanded ? restHeight + pull : photoHeight + pull) / restHeight),
        }, { scale: backgroundScale });

        [[titleRef.current!, titleShift], [subtitleRef.current!, subtitleShift]].forEach(([line, shift]) => {
          const element = line as HTMLElement;
          const from = element.style.translate || `0 ${pull}px`;
          element.style.translate = isExpanded ? shift as string : '';
          glide(element, { translate: from }, { translate: isExpanded ? shift as string : '0 0' });
        });

        const photoElement = photoRef.current;
        const shape = shapeRef.current;
        if (!photoElement || !shape) return;
        photoElement.style.translate = '';
        photoElement.style.scale = '';
        addExtraClass(root, styles.photoShown);
        const full = { translate: '0 0', scale: '1' };
        const flight = isExpanded ? glide(photoElement, small, full) : glide(photoElement, full, small);
        const radius = isExpanded ? ['50%', '0%'] : ['0%', '50%'];
        shape.animate(radius.map((borderRadius) => ({ borderRadius })), {
          duration: getDuration() * (isExpanded ? 1 : 0.6), easing: EASING, fill: 'forwards',
        });
        if (!isExpanded) {
          const hide = () => {
            if (!wasExpandedRef.current) removeExtraClass(root, styles.photoShown);
          };
          if (flight) flight.onfinish = hide;
          else hide();
        }
      };
    });
  }, [isExpanded]);

  // The gestures of the header take over only at the very top of the page
  useEffect(() => {
    const scroller = rootRef.current?.closest<HTMLElement>('.mg-hero-scroll');
    if (!scroller) return undefined;

    let startX = 0;
    let startY = 0;
    let direction: 'x' | 'y' | 'none' | undefined;
    let isOnHeader = false;
    let isTouching = false;
    let snapTimer: number | undefined;

    function handleStart(e: TouchEvent) {
      isTouching = true;
      window.clearTimeout(snapTimer);
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      isOnHeader = rootRef.current!.contains(e.target as Node);
      direction = e.touches.length > 1 || scroller!.scrollTop > 0 ? 'none' : undefined;
    }

    function handleMove(e: TouchEvent) {
      if (direction === 'none') return;
      const x = e.touches[0].clientX - startX;
      const y = e.touches[0].clientY - startY;
      if (!direction) {
        if (Math.max(Math.abs(x), Math.abs(y)) < DIRECTION_SLOP) {
          // iOS starts its own scroll unless the very first move is taken
          if (y > 0 && y > Math.abs(x)) e.preventDefault();
          return;
        }
        const isHorizontal = Math.abs(x) > Math.abs(y);
        const isExpandedNow = wasExpandedRef.current;
        if (isHorizontal) direction = isExpandedNow && isOnHeader ? 'x' : 'none';
        else direction = y > 0 || isExpandedNow ? 'y' : 'none';
        if (direction === 'none') return;
      }
      if (e.cancelable) e.preventDefault();
      if (direction === 'x') {
        if (Math.abs(x) < SWIPE_DISTANCE) return;
        direction = 'none';
        if (x > 0) previous();
        else next();
        return;
      }

      if (y < 0) {
        if (wasExpandedRef.current && y < -COLLAPSE_DRAG) {
          direction = 'none';
          collapse();
        }
        return;
      }
      const pull = MAX_PULL * (1 - 1 / (y / (MAX_PULL * 1.6) + 1));
      applyPull(pull);
      if (pull > EXPAND_PULL && !wasExpandedRef.current && getCanExpand()) {
        direction = 'none';
        handleExpand();
      }
    }

    function handleEnd(e: TouchEvent) {
      if (e.touches.length) return;
      isTouching = false;
      if (direction === 'y') springBack();
      direction = undefined;
      scheduleSnap();
    }

    function scheduleSnap() {
      window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => {
        if (isTouching) return;
        requestMeasure(() => {
          const { scrollTop } = scroller!;
          if (scrollTop <= 0 || scrollTop >= COLLAPSE_DISTANCE) return;
          if (wasExpandedRef.current) return;
          const top = scrollTop < COLLAPSE_DISTANCE / 2 ? 0 : COLLAPSE_DISTANCE;
          scroller!.scrollTo({ top, behavior: getHasMotion() ? 'smooth' : 'instant' });
        });
      }, SNAP_DELAY);
    }

    function handleScroll() {
      if (wasExpandedRef.current && scroller!.scrollTop > COLLAPSE_DRAG) collapse();
      if (!isTouching) scheduleSnap();
    }

    scroller.addEventListener('touchstart', handleStart, { passive: true });
    scroller.addEventListener('touchmove', handleMove, { passive: false });
    scroller.addEventListener('touchend', handleEnd, { passive: true });
    scroller.addEventListener('touchcancel', handleEnd, { passive: true });
    scroller.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.clearTimeout(snapTimer);
      scroller.removeEventListener('touchstart', handleStart);
      scroller.removeEventListener('touchmove', handleMove);
      scroller.removeEventListener('touchend', handleEnd);
      scroller.removeEventListener('touchcancel', handleEnd);
      scroller.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const getCanExpand = useLastCallback(() => Boolean(canExpand));
  const collapse = useLastCallback(() => onCollapse?.());
  const previous = useLastCallback(() => onPrevious());
  const next = useLastCallback(() => onNext());

  return (
    <>
      <div
        ref={rootRef}
        className={buildClassName(
          'mg-hero',
          styles.root,
          isExpanded && buildClassName(styles.expanded, 'mg-hero-open'),
          isPlain && styles.plain,
          isTall && styles.tall,
          className,
        )}
        style={style}
      >
        <div className={styles.backgroundFade}>
          <div ref={backgroundRef} className={buildClassName('mg-hero-background', styles.background)}>
            {background}
            <div className="mg-ownBanner"><LookVideo kind="banner" userId={lookUserId} ref={videoRef} /></div>
          </div>
        </div>
        <div className={buildClassName('mg-hero-edge', styles.edge)} />
        {hasSound && <LookSound userId={lookUserId} videoRef={videoRef} className={styles.sound} />}
        <svg className={styles.neck} viewBox="0 0 96 18" aria-hidden>
          <path d="M0 0C22 0 26 18 48 18S74 0 96 0Z" />
        </svg>
        <div className={styles.avatar}>
          <div ref={avatarRef} className={styles.avatarPull}>{avatar}</div>
        </div>
        {Boolean(photo) && (
          <div className={styles.photoClip}>
            <div ref={photoRef} className={styles.photo}>
              <div ref={shapeRef} className={styles.photoShape}>
                {photo}
                <div className={styles.shade} />
              </div>
            </div>
          </div>
        )}
        {Boolean(dashes) && <div className={styles.dashes}>{dashes}</div>}
        <div ref={textRef} className={buildClassName(styles.text, 'info')}>
          <div ref={titleRef} className={styles.title}><div className="mg-hero-title">{title}</div></div>
          <div ref={subtitleRef} className={buildClassName(styles.subtitle, 'mg-hero-subtitle')}>
            <div>{subtitle}</div>
          </div>
          {Boolean(extra) && <div className={styles.extra}>{extra}</div>}
        </div>
        {Boolean(gifts) && (
          <div className={styles.gifts}><div ref={giftsRef} className={styles.giftsPull}>{gifts}</div></div>
        )}
      </div>
      <div
        ref={spacerRef}
        className={buildClassName(
          'mg-hero-space', styles.space, isExpanded && styles.spaceExpanded, isTall && styles.tall,
        )}
      />
    </>
  );
};

function getHasMotion() {
  return !document.body.classList.contains('no-page-transitions');
}

function getDuration() {
  return getHasMotion() ? DURATION : 0;
}

function glide(element: HTMLElement, from: Move, to: Move) {
  if (!getHasMotion()) return undefined;
  return element.animate([from, to], { duration: DURATION, easing: EASING });
}

export default memo(IosProfileHero);
