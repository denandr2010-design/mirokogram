import type { ElementRef } from '../../../lib/teact/teact';
import { useEffect, useRef } from '../../../lib/teact/teact';

import { clamp } from '../../../util/math';
import {
  buildMorph, getButtonShare, getIndexAt, getPillX, getPositionAt, getShare, getTabCenter, MORPH_DURATION,
  type PillGeometry,
} from './pillGeometry';

import useLastCallback from '../../../hooks/useLastCallback';

// The pill springs from tab to tab and follows a finger. Flights are computed ahead and handed to the browser, so a
// heavy screen that opens at the same time can't make them stutter

type State = { position: number; velocity: number };
type Flight = { startedAt: number; states: State[]; animations: Animation[] };

const FRAME = 1 / 60;
const STIFFNESS = 430;
const DAMPING = 34;
const MAX_FRAMES = 80;
const DRAG_THRESHOLD = 6;
// A tab may open a screen of its own instead of getting selected
const RETURN_DELAY = 450;
const MORPH_SELECTORS = {
  stage: '[data-stage]', drop: '[data-drop]', button: '[data-compose]', icon: '[data-compose-icon]',
};

export default function usePillMotion({
  rootRef, geometry, unit, activeIndex, isButtonActive, withButton, onSelect,
}: {
  rootRef: ElementRef<HTMLElement>;
  geometry: PillGeometry;
  unit: number;
  activeIndex: number;
  isButtonActive?: boolean;
  withButton: boolean;
  onSelect: (index: number) => void;
}) {
  const { count, tabWidth, width } = geometry;
  const selectedIndex = isButtonActive ? count : activeIndex;
  const stateRef = useRef<State>({ position: Math.max(0, selectedIndex), velocity: 0 });
  const flightRef = useRef<Flight>();
  const targetRef = useRef(Math.max(0, selectedIndex));
  const isHeldRef = useRef(false);
  const flyRef = useRef<((index: number) => void) | undefined>();
  const morphRef = useRef<Animation[]>();
  const handleSelect = useLastCallback(onSelect);
  const getSelectedIndex = useLastCallback(() => selectedIndex);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !count) return undefined;
    const shape = { count, tabWidth, width };

    const pill = root.querySelector<HTMLElement>('[data-pill]')!;
    const tabs = [...root.querySelectorAll<HTMLElement>('[data-tab]')];
    const darkIcons = tabs.map((tab) => tab.querySelector<HTMLElement>('[data-selected-icon]'));
    const lightIcons = tabs.map((tab) => tab.querySelector<HTMLElement>('[data-icon]'));
    const buttonParts = {
      fill: root.querySelector<HTMLElement>('[data-button-fill]'),
      dark: root.querySelector<HTMLElement>('[data-button-dark]'),
      light: root.querySelector<HTMLElement>('[data-button-light]'),
    };
    let left = 0;
    let startX = 0;
    let pointerPosition = 0;
    let isDragged = false;
    let frame: number | undefined;
    let lastTime = 0;
    let returnTimer: number | undefined;

    const buildPill = ({ position }: State) => ({
      transform: `translate3d(${getPillX(shape, position) * unit}px, 0, 0)`,
    });
    const buildTab = (index: number, { position }: State) => ({
      transform: `translate3d(${getTabCenter(shape, index, position) * unit}px, 0, 0) translateX(-50%)`,
    });
    const getOpacity = (index: number, { position }: State) => clamp(getShare(index, position) * 1.6 - 0.3, 0, 1);

    // The pill turns into the background of the button as it comes near
    const getButtonOpacity = ({ position }: State) => clamp(getButtonShare(count, position) * 2 - 0.9, 0, 1);

    function apply(state: State) {
      stateRef.current = state;
      Object.assign(pill.style, buildPill(state));
      const buttonOpacity = getButtonOpacity(state);
      pill.style.opacity = String(1 - buttonOpacity);
      if (buttonParts.fill) buttonParts.fill.style.opacity = String(buttonOpacity);
      if (buttonParts.dark) buttonParts.dark.style.opacity = String(buttonOpacity);
      if (buttonParts.light) buttonParts.light.style.opacity = String(1 - buttonOpacity);
      tabs.forEach((tab, index) => {
        Object.assign(tab.style, buildTab(index, state));
        const opacity = getOpacity(index, state);
        if (darkIcons[index]) darkIcons[index].style.opacity = String(opacity);
        if (lightIcons[index]) lightIcons[index].style.opacity = String(1 - opacity);
      });
    }

    function step({ position, velocity }: State, target: number, delta: number): State {
      const next = velocity + (STIFFNESS * (target - position) - DAMPING * velocity) * delta;
      return { velocity: next, position: position + next * delta };
    }

    function stopFlight() {
      const flight = flightRef.current;
      if (!flight) return;
      flightRef.current = undefined;
      const index = Math.round((performance.now() - flight.startedAt) / 1000 / FRAME);
      apply(flight.states[Math.min(index, flight.states.length - 1)]);
      flight.animations.forEach((animation) => animation.cancel());
    }

    function flyTo(index: number) {
      stopFlight();
      const settled = { position: index, velocity: 0 };
      const start = stateRef.current;
      apply(settled);
      if (document.body.classList.contains('no-page-transitions') || Math.abs(start.position - index) < 0.01) return;

      const states = [start];
      while (states.length < MAX_FRAMES) {
        const next = step(states[states.length - 1], index, FRAME);
        states.push(next);
        if (Math.abs(next.position - index) < 0.004 && Math.abs(next.velocity) < 0.06) break;
      }
      states.push(settled);

      const options: KeyframeAnimationOptions = { duration: states.length * FRAME * 1000, easing: 'linear' };
      const buttonOpacities = states.map(getButtonOpacity);
      const shown = buttonOpacities.map((opacity) => ({ opacity }));
      const hidden = buttonOpacities.map((opacity) => ({ opacity: 1 - opacity }));
      const animations = [
        pill.animate(states.map((state, i) => ({ ...buildPill(state), ...hidden[i] })), options),
        buttonParts.fill?.animate(shown, options),
        buttonParts.dark?.animate(shown, options),
        buttonParts.light?.animate(hidden, options),
      ].filter(Boolean);
      tabs.forEach((tab, i) => {
        animations.push(tab.animate(states.map((state) => buildTab(i, state)), options));
        const opacities = states.map((state) => getOpacity(i, state));
        if (!opacities.some(Boolean)) return;
        const dark = darkIcons[i]?.animate(opacities.map((opacity) => ({ opacity })), options);
        const light = lightIcons[i]?.animate(opacities.map((opacity) => ({ opacity: 1 - opacity })), options);
        if (dark && light) animations.push(dark, light);
      });
      const flight = { startedAt: performance.now(), states, animations };
      flightRef.current = flight;
      animations[0].onfinish = () => {
        if (flightRef.current === flight) flightRef.current = undefined;
      };
    }

    function follow(time: number) {
      frame = undefined;
      if (!isHeldRef.current) return;
      const delta = clamp((time - lastTime) / 1000, 0.001, 0.024);
      lastTime = time;
      apply(step(stateRef.current, pointerPosition, delta));
      const { position, velocity } = stateRef.current;
      if (Math.abs(position - pointerPosition) < 0.002 && Math.abs(velocity) < 0.02) return;
      frame = requestAnimationFrame(follow);
    }

    const toX = (e: PointerEvent) => (e.clientX - left) / unit;

    function handlePointerDown(e: PointerEvent) {
      if (e.button !== 0 || (e.target as Element).closest('[data-compose]')) return;
      left = root!.querySelector('[data-stage]')!.getBoundingClientRect().left;
      const position = targetRef.current;
      startX = e.clientX;
      isDragged = false;
      isHeldRef.current = true;
      window.clearTimeout(returnTimer);
      root!.setPointerCapture(e.pointerId);
      const index = getIndexAt(shape, toX(e), position);
      pointerPosition = index;
      flyTo(index);
    }

    function handlePointerMove(e: PointerEvent) {
      if (!isHeldRef.current) return;
      if (!isDragged && Math.abs(e.clientX - startX) < DRAG_THRESHOLD) return;
      if (!isDragged) stopFlight();
      isDragged = true;
      pointerPosition = getPositionAt(shape, toX(e));
      if (document.body.classList.contains('no-page-transitions') || frame !== undefined) return;
      lastTime = performance.now();
      frame = requestAnimationFrame(follow);
    }

    function release(isCanceled?: boolean) {
      if (!isHeldRef.current) return;
      isHeldRef.current = false;
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      const index = isCanceled ? targetRef.current : Math.round(pointerPosition);
      targetRef.current = index;
      if (isDragged || isCanceled) flyTo(index);
      if (isCanceled) return;
      handleSelect(index);
      returnTimer = window.setTimeout(() => {
        const active = getSelectedIndex();
        if (active === targetRef.current || isHeldRef.current || active < 0) return;
        targetRef.current = active;
        flyTo(active);
      }, RETURN_DELAY);
    }

    const handlePointerUp = () => release();
    const handlePointerCancel = () => release(true);

    flyRef.current = flyTo;
    targetRef.current = clamp(getSelectedIndex(), 0, count);
    apply({ position: targetRef.current, velocity: 0 });
    root.addEventListener('pointerdown', handlePointerDown);
    root.addEventListener('pointermove', handlePointerMove);
    root.addEventListener('pointerup', handlePointerUp);
    root.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      flyRef.current = undefined;
      isHeldRef.current = false;
      window.clearTimeout(returnTimer);
      if (frame !== undefined) cancelAnimationFrame(frame);
      flightRef.current?.animations.forEach((animation) => animation.cancel());
      flightRef.current = undefined;
      root.removeEventListener('pointerdown', handlePointerDown);
      root.removeEventListener('pointermove', handlePointerMove);
      root.removeEventListener('pointerup', handlePointerUp);
      root.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [count, tabWidth, width, unit, rootRef]);

  // The screen may also change without the bar, for example on the back gesture
  useEffect(() => {
    if (selectedIndex === targetRef.current || isHeldRef.current || selectedIndex < 0) return;
    targetRef.current = selectedIndex;
    flyRef.current?.(selectedIndex);
  }, [selectedIndex]);

  const getWithButton = useLastCallback(() => withButton);

  // One set of animations plays forth and back, so it may turn around halfway
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !count) return undefined;
    const morph = buildMorph({ count, tabWidth, width }, unit);
    const animations = (Object.keys(morph) as (keyof typeof morph)[]).flatMap((key) => {
      const element = root.querySelector(MORPH_SELECTORS[key]);
      return element ? [element.animate(morph[key], { duration: MORPH_DURATION, fill: 'both', easing: 'linear' })] : [];
    });
    animations.forEach((animation) => {
      animation.pause();
      animation.currentTime = getWithButton() ? MORPH_DURATION : 0;
    });
    morphRef.current = animations;

    return () => {
      morphRef.current = undefined;
      animations.forEach((animation) => animation.cancel());
    };
  }, [count, tabWidth, width, unit, rootRef]);

  useEffect(() => {
    const isStill = document.body.classList.contains('no-page-transitions');
    morphRef.current?.forEach((animation) => {
      const end = withButton ? MORPH_DURATION : 0;
      if (animation.currentTime === end) return;
      if (isStill) {
        animation.pause();
        animation.currentTime = end;
        return;
      }
      animation.playbackRate = withButton ? 1 : -1;
      animation.play();
    });
  }, [withButton]);
}
