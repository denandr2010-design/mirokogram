import { memo, useState } from '../../../lib/teact/teact';

import type { ApiRoundVideoShape } from '../../../api/types';
import type { RoundVideoCamera } from '../../../util/videoRecording/types';

import buildClassName from '../../../util/buildClassName';
import { getShapePath } from '../../../util/roundVideo/shapes';

import useTimeout from '../../../hooks/schedulers/useTimeout';
import useLastCallback from '../../../hooks/useLastCallback';

import styles from './RoundVideoRecorder.module.scss';

type OwnProps = {
  isShown?: boolean;
  shape: ApiRoundVideoShape;
  camera?: RoundVideoCamera;
  isLightOn?: boolean;
  onShapeChange: (shape: ApiRoundVideoShape) => void;
  isDual?: boolean;
  onFlip: NoneToVoidFunction;
  onDualToggle: NoneToVoidFunction;
  onLightToggle: NoneToVoidFunction;
  onPause: NoneToVoidFunction;
};

const ICON_SIZE = 24;
const SHAPES_CLOSE_DELAY_MS = 4000;
const SHAPES_CLOSE_DELAY_AFTER_CHOICE_MS = 1200;
const SHAPES: { shape: ApiRoundVideoShape; title: string; path: string }[] = [
  { shape: 'circle', title: 'Круг', path: buildIconPath('circle') },
  { shape: 'heart', title: 'Сердце', path: buildIconPath('heart') },
  { shape: 'hexagon', title: 'Шестиугольник', path: buildIconPath('hexagon') },
  { shape: 'squircle', title: 'Квадрат', path: buildIconPath('squircle') },
];

// Everything reacts to the press itself: with another finger on the main button there are no clicks
const RoundVideoControls = ({
  isShown, shape, camera, isLightOn, isDual, onShapeChange, onFlip, onDualToggle, onLightToggle, onPause,
}: OwnProps) => {
  const [areShapesOpen, setAreShapesOpen] = useState(false);
  const [closeDelay, setCloseDelay] = useState<number | undefined>();

  useTimeout(() => {
    setAreShapesOpen(false);
    setCloseDelay(undefined);
  }, closeDelay);

  const handleShapePress = useLastCallback((option: ApiRoundVideoShape) => {
    if (!areShapesOpen) {
      setAreShapesOpen(true);
      setCloseDelay(SHAPES_CLOSE_DELAY_MS);
      return;
    }

    if (option === shape) {
      setAreShapesOpen(false);
      setCloseDelay(undefined);
      return;
    }

    onShapeChange(option);
    setCloseDelay(SHAPES_CLOSE_DELAY_AFTER_CHOICE_MS);
  });

  return (
    <div className={buildClassName(styles.controls, isShown && styles.controlsShown, isLightOn && styles.controlsLit)}>
      {camera && (camera.isFront || camera.hasTorch) && (
        <button
          type="button"
          className={buildClassName(
            styles.control, isLightOn && styles.lightOn, areShapesOpen && styles.controlHidden,
          )}
          aria-label="Свет"
          aria-pressed={isLightOn}
          onPointerDown={onLightToggle}
        >
          <svg viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`} className={styles.controlIcon}>
            <path className={styles.filled} d="M13.5 3 6 13.2h5.2L10.3 21 18 10.6h-5.3z" />
            {!isLightOn && <path d="M5 4.5 19 19.5" />}
          </svg>
        </button>
      )}
      {camera?.canFlip && (
        <button type="button" className={styles.control} aria-label="Повернуть камеру" onPointerDown={onFlip}>
          <svg
            viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`}
            className={buildClassName(styles.controlIcon, styles.flipIcon, !camera.isFront && styles.flipped)}
          >
            <path d="M5 11.5a7 7 0 0 1 12.6-3.7M19 12.5a7 7 0 0 1-12.6 3.7" />
            <path className={styles.filled} d="M2.8 10.6h4.4L5 13.6zM21.2 13.4h-4.4L19 10.4z" />
          </svg>
        </button>
      )}
      {camera?.canFlip && (
        <button
          type="button"
          className={buildClassName(styles.control, isDual && styles.dualOn)}
          aria-label="Две камеры"
          aria-pressed={isDual}
          onPointerDown={onDualToggle}
        >
          <svg viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`} className={styles.controlIcon}>
            <path d="M12.6 5.1a7.6 7.6 0 1 0 7 7" />
            <circle cx="17.3" cy="6.9" r="3.1" />
          </svg>
        </button>
      )}
      <div className={buildClassName(styles.shapes, areShapesOpen && styles.shapesOpen)}>
        {SHAPES.map(({ shape: option, title, path }) => (
          <button
            key={option}
            type="button"
            className={buildClassName(styles.shape, option === shape && styles.shapeChosen)}
            aria-label={title}
            aria-pressed={option === shape}
            tabIndex={areShapesOpen || option === shape ? undefined : -1}
            onPointerDown={() => handleShapePress(option)}
          >
            <svg viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`} className={styles.controlIcon}>
              <path d={path} />
            </svg>
          </button>
        ))}
      </div>
      <button type="button" className={styles.control} aria-label="Пауза" onPointerDown={onPause}>
        <svg viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`} className={styles.controlIcon}>
          <path className={styles.pauseLines} d="M8.5 6.5v11M15.5 6.5v11" />
        </svg>
      </button>
    </div>
  );
};

function buildIconPath(shape: ApiRoundVideoShape) {
  return getShapePath(shape, ICON_SIZE / 2, ICON_SIZE - 7);
}

export default memo(RoundVideoControls);
