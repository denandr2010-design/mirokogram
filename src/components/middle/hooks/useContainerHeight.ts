import type { ElementRef } from '../../../lib/teact/teact';
import { useEffect, useRef, useSignal } from '../../../lib/teact/teact';

import useLastCallback from '../../../hooks/useLastCallback';
import useResizeObserver from '../../../hooks/useResizeObserver';

export default function useContainerHeight(containerRef: ElementRef<HTMLDivElement>, isComposerVisible: boolean) {
  const [getContainerHeight, setContainerHeight] = useSignal<number | undefined>();

  const viewportHeightRef = useRef<number>();

  // Container resize observer (caused by Composer reply/webpage panels)
  const handleResize = useLastCallback((entry: ResizeObserverEntry) => {
    setContainerHeight(entry.contentRect.height);
  });

  useResizeObserver(containerRef, handleResize);

  useEffect(() => {
    // A height from before the keyboard has opened would throw the list up by the height of the keyboard
    const viewportHeight = Math.round(window.visualViewport?.height ?? window.innerHeight);
    const isSameViewport = viewportHeightRef.current === viewportHeight;
    viewportHeightRef.current = viewportHeight;
    const currentNormalHeight = isSameViewport ? Number(containerRef.current!.dataset.normalHeight) || 0 : 0;
    const containerHeight = getContainerHeight();

    if (containerHeight && containerHeight > currentNormalHeight && isComposerVisible) {
      containerRef.current!.dataset.normalHeight = String(containerHeight);
    }
  }, [isComposerVisible, containerRef, getContainerHeight]);

  const prevContainerHeightRef = useRef<number>();

  return [getContainerHeight, prevContainerHeightRef] as const;
}
