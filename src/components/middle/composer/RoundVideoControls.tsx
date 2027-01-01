import { memo } from '../../../lib/teact/teact';

import type { ApiRoundVideoShape } from '../../../api/types';
import type { RoundVideoCamera } from '../../../util/videoRecording/types';

import buildClassName from '../../../util/buildClassName';
import { getShapePath } from '../../../util/roundVideo/shapes';

import styles from './RoundVideoRecorder.module.scss';

type OwnProps = {
  isShown?: boolean;
  shape: ApiRoundVideoShape;
  camera?: RoundVideoCamera;
  isLightOn?: boolean;
  onShapeChange: (shape: ApiRoundVideoShape) => void;
  onFlip: NoneToVoidFunction;
  onLightToggle: NoneToVoidFunction;
};

const ICON_SIZE = 24;
const SHAPES: { shape: ApiRoundVideoShape; title: string; path: string }[] = [
  { shape: 'circle', title: 'Круг', path: buildIconPath('circle') },
  { shape: 'squircle', title: 'Квадрат', path: buildIconPath('squircle') },
  { shape: 'hexagon', title: 'Шестиугольник', path: buildIconPath('hexagon') },
  { shape: 'heart', title: 'Сердце', path: buildIconPath('heart') },
];

// Everything reacts to the press itself: with another finger on the main button there are no clicks
const RoundVideoControls = ({
  isShown, shape, camera, isLightOn, onShapeChange, onFlip, onLightToggle,
}: OwnProps) => {
  return (
    <div className={buildClassName(styles.controls, isShown && styles.controlsShown)}>
      <div className={styles.island}>
        {SHAPES.map(({ shape: option, title, path }) => (
          <button
            key={option}
            type="button"
            className={buildClassName(styles.control, option === shape && styles.controlActive)}
            aria-label={title}
            aria-pressed={option === shape}
            onPointerDown={() => onShapeChange(option)}
          >
            <svg viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`} className={styles.controlIcon}>
              <path d={path} />
            </svg>
          </button>
        ))}
      </div>
      {camera?.canFlip && (
        <button
          type="button"
          className={buildClassName(styles.island, styles.control)}
          aria-label="Повернуть камеру"
          onPointerDown={onFlip}
        >
          <svg
            viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`}
            className={buildClassName(styles.controlIcon, styles.flipIcon, !camera.isFront && styles.flipped)}
          >
            <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.5M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 20v-4.5h4.5" />
          </svg>
        </button>
      )}
      {camera && (camera.isFront || camera.hasTorch) && (
        <button
          type="button"
          className={buildClassName(styles.island, styles.control, isLightOn && styles.controlActive)}
          aria-label="Свет"
          aria-pressed={isLightOn}
          onPointerDown={onLightToggle}
        >
          <svg viewBox={`0 0 ${ICON_SIZE} ${ICON_SIZE}`} className={styles.controlIcon}>
            <path d="M13.5 2.5 5 13.5h6l-1.5 8 9-11.5h-6z" />
          </svg>
        </button>
      )}
    </div>
  );
};

function buildIconPath(shape: ApiRoundVideoShape) {
  return getShapePath(shape, ICON_SIZE / 2, ICON_SIZE - 4);
}

export default memo(RoundVideoControls);
