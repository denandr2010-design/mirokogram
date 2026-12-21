import type { ElementRef } from '../../../lib/teact/teact';
import { useEffect, useRef } from '../../../lib/teact/teact';

import { requestMutation } from '../../../lib/fasterdom/fasterdom';
import { clamp } from '../../../util/math';

import useLastCallback from '../../../hooks/useLastCallback';

// The liquid drop of the iOS tab bar. It lies on the selected tab, lifts and magnifies the icons under a finger,
// stretches with speed and springs into place. While a finger leads it, positions are set frame by frame. Once released,
// the whole flight is computed ahead and handed to the browser, so a heavy screen switch can't make it stutter.

type LensState = {
  x: number;
  velocity: number;
  lift: number;
  liftVelocity: number;
};

type Flight = {
  startedAt: number;
  states: LensState[];
  animations: Animation[];
};

const FRAME = 1 / 60;
const STIFFNESS = 380;
const DAMPING = 29;
const LIFT_STIFFNESS = 520;
const LIFT_DAMPING = 26;
const MAX_FLIGHT_FRAMES = 90;
const LIFT_SCALE_X = 0.16;
const LIFT_SCALE_Y = 0.24;
const LIFT_ZOOM = 0.14;
const STRETCH = 0.00012;
const MAX_STRETCH = 0.22;
const DRAG_THRESHOLD = 6;

export default function useGlassLens({
  rootRef, rowRef, lensRef, innerRef, count, activeIndex, isDisabled, onSelect,
}: {
  rootRef: ElementRef<HTMLElement>;
  rowRef: ElementRef<HTMLDivElement>;
  lensRef: ElementRef<HTMLDivElement>;
  innerRef: ElementRef<HTMLDivElement>;
  count: number;
  activeIndex: number;
  isDisabled?: boolean;
  onSelect: (index: number) => void;
}) {
  const stateRef = useRef<LensState>({ x: 0, velocity: 0, lift: 0, liftVelocity: 0 });
  const flightRef = useRef<Flight>();
  const targetIndexRef = useRef(activeIndex);
  const isHeldRef = useRef(false);
  const flyRef = useRef<((index: number) => void) | undefined>();
  const handleSelect = useLastCallback(onSelect);

  useEffect(() => {
    const root = rootRef.current;
    const row = rowRef.current;
    const lens = lensRef.current;
    const inner = innerRef.current;
    if (isDisabled || !root || !row || !lens || !inner) return undefined;

    let width = 0;
    let height = 0;
    let pointerX = 0;
    let frame: number | undefined;
    let lastTime = 0;

    const getTabWidth = () => width / count;
    const getCenter = (index: number) => getTabWidth() * (index + 0.5);
    const getHasMotion = () => !document.body.classList.contains('no-page-transitions');

    function buildStyles({ x, velocity, lift }: LensState) {
      const tabWidth = getTabWidth();
      const stretch = Math.min(Math.abs(velocity) * STRETCH, MAX_STRETCH);
      const scaleX = 1 + lift * LIFT_SCALE_X + stretch;
      const scaleY = 1 + lift * LIFT_SCALE_Y - stretch * 0.6;
      const zoom = 1 + lift * LIFT_ZOOM;
      const zoomX = zoom / scaleX;
      const zoomY = zoom / scaleY;
      const halfX = tabWidth / 2 * scaleX;
      const halfY = height / 2 * scaleY;
      const radius = Math.min(halfX, halfY);
      const [left, right, top, bottom] = [x - halfX, x + halfX, height / 2 - halfY, height / 2 + halfY];
      const arc = (toX: number, toY: number) => `A${radius} ${radius} 0 0 1 ${toX} ${toY}`;

      return {
        lens: `translate3d(${x - tabWidth / 2}px, 0, 0) scale(${scaleX}, ${scaleY})`,
        // The copy of the tabs stays in place under the moving drop, only larger
        inner: `translate3d(${tabWidth / 2 - x * zoomX}px, ${height / 2 * (1 - zoomY)}px, 0) scale(${zoomX}, ${zoomY})`,
        // The tabs under the drop are cut out, so that only their enlarged copies show
        row: `path(evenodd, "M-20 -20H${width + 20}V${height + 20}H-20Z M${left + radius} ${top}H${right - radius}`
          + `${arc(right, top + radius)}V${bottom - radius}${arc(right - radius, bottom)}H${left + radius}`
          + `${arc(left, bottom - radius)}V${top + radius}${arc(left + radius, top)}Z")`,
      };
    }

    function apply(state: LensState) {
      const styles = buildStyles(state);
      lens!.style.transform = styles.lens;
      inner!.style.transform = styles.inner;
      row!.style.clipPath = styles.row;
    }

    function step(state: LensState, targetX: number, targetLift: number, delta: number): LensState {
      const velocity = state.velocity + (STIFFNESS * (targetX - state.x) - DAMPING * state.velocity) * delta;
      const liftVelocity = state.liftVelocity
        + (LIFT_STIFFNESS * (targetLift - state.lift) - LIFT_DAMPING * state.liftVelocity) * delta;
      return {
        velocity, liftVelocity, x: state.x + velocity * delta, lift: state.lift + liftVelocity * delta,
      };
    }

    function stopFlight() {
      const flight = flightRef.current;
      if (!flight) return;
      flightRef.current = undefined;
      const index = Math.round((performance.now() - flight.startedAt) / 1000 / FRAME);
      stateRef.current = flight.states[Math.min(index, flight.states.length - 1)];
      apply(stateRef.current);
      flight.animations.forEach((animation) => animation.cancel());
    }

    function flyTo(index: number) {
      stopFlight();
      const targetX = getCenter(index);
      const settled = { x: targetX, velocity: 0, lift: 0, liftVelocity: 0 };
      const isFar = Math.abs(stateRef.current.x - targetX) > 1;

      if (!getHasMotion()) {
        stateRef.current = settled;
        apply(settled);
        return;
      }

      const states = [stateRef.current];
      // A tapped drop hops: it lifts on the way and lands on the new tab
      const hopFrames = isFar ? 8 : 0;
      while (states.length < MAX_FLIGHT_FRAMES) {
        const last = states[states.length - 1];
        const next = step(last, targetX, states.length < hopFrames ? 1 : 0, FRAME);
        states.push(next);
        if (Math.abs(next.x - targetX) < 0.3 && Math.abs(next.velocity) < 4 && Math.abs(next.lift) < 0.005) break;
      }
      states.push(settled);

      const frames = states.map(buildStyles);
      const options: KeyframeAnimationOptions = { duration: states.length * FRAME * 1000, easing: 'linear' };
      stateRef.current = settled;
      apply(settled);
      const animations = [
        lens!.animate(frames.map((styles) => ({ transform: styles.lens })), options),
        inner!.animate(frames.map((styles) => ({ transform: styles.inner })), options),
        row!.animate(frames.map((styles) => ({ clipPath: styles.row })), options),
      ];
      const flight = { startedAt: performance.now(), states, animations };
      flightRef.current = flight;
      animations[0].onfinish = () => {
        if (flightRef.current === flight) flightRef.current = undefined;
      };
    }

    function follow(time: number) {
      frame = undefined;
      if (!isHeldRef.current) return;
      const delta = clamp((time - lastTime) / 1000, 0.001, 0.032);
      lastTime = time;
      stateRef.current = step(stateRef.current, pointerX, 1, delta);
      apply(stateRef.current);
      const { x, velocity, lift } = stateRef.current;
      // A finger at rest needs no frames
      if (Math.abs(x - pointerX) < 0.1 && Math.abs(velocity) < 1 && Math.abs(lift - 1) < 0.002) return;
      frame = requestAnimationFrame(follow);
    }

    function startFollowing() {
      if (frame !== undefined) return;
      lastTime = performance.now();
      frame = requestAnimationFrame(follow);
    }

    function measure() {
      const isChanged = row!.offsetWidth !== width || row!.offsetHeight !== height;
      width = row!.offsetWidth;
      height = row!.offsetHeight;
      if (!isChanged || isHeldRef.current) return;
      stopFlight();
      stateRef.current = { x: getCenter(targetIndexRef.current), velocity: 0, lift: 0, liftVelocity: 0 };
      requestMutation(() => apply(stateRef.current));
    }

    let rowLeft = 0;
    let startX = 0;
    let isDragged = false;
    const toLensX = (e: PointerEvent) => clamp(e.clientX - rowLeft, getTabWidth() / 2, width - getTabWidth() / 2);

    function handlePointerDown(e: PointerEvent) {
      if (e.button !== 0) return;
      stopFlight();
      rowLeft = row!.getBoundingClientRect().left;
      startX = e.clientX;
      isDragged = false;
      isHeldRef.current = true;
      root!.setPointerCapture(e.pointerId);
      // The drop flies to the tab under the finger at once
      pointerX = getCenter(clamp(Math.floor((e.clientX - rowLeft) / getTabWidth()), 0, count - 1));
      root!.dataset.held = 'true';
      if (getHasMotion()) startFollowing();
    }

    function handlePointerMove(e: PointerEvent) {
      if (!isHeldRef.current) return;
      if (!isDragged && Math.abs(e.clientX - startX) < DRAG_THRESHOLD) return;
      isDragged = true;
      pointerX = toLensX(e);
      if (getHasMotion()) startFollowing();
    }

    function release(isCanceled?: boolean) {
      if (!isHeldRef.current) return;
      isHeldRef.current = false;
      delete root!.dataset.held;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      const index = isCanceled ? targetIndexRef.current
        : clamp(Math.floor(pointerX / getTabWidth()), 0, count - 1);
      targetIndexRef.current = index;
      flyTo(index);
      if (!isCanceled) handleSelect(index);
    }

    const handlePointerUp = () => release();
    const handlePointerCancel = () => release(true);

    flyRef.current = flyTo;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    root.addEventListener('pointerdown', handlePointerDown);
    root.addEventListener('pointermove', handlePointerMove);
    root.addEventListener('pointerup', handlePointerUp);
    root.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      flyRef.current = undefined;
      isHeldRef.current = false;
      if (frame !== undefined) cancelAnimationFrame(frame);
      observer.disconnect();
      root.removeEventListener('pointerdown', handlePointerDown);
      root.removeEventListener('pointermove', handlePointerMove);
      root.removeEventListener('pointerup', handlePointerUp);
      root.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [count, isDisabled, rootRef, rowRef, lensRef, innerRef]);

  // The screen may also change without the bar, for example on the back gesture
  useEffect(() => {
    if (activeIndex < 0 || activeIndex === targetIndexRef.current || isHeldRef.current) return;
    targetIndexRef.current = activeIndex;
    flyRef.current?.(activeIndex);
  }, [activeIndex, count]);
}
