import { memo } from '../../../lib/teact/teact';

import styles from './PhoneVideoPlayer.module.scss';

type OwnProps = {
  name: 'back' | 'forward' | 'rotate' | 'unrotate';
  text?: number;
};

const PATHS = {
  back: 'M9.2 4.3 5.6 7.4l3.6 3.1M6 7.4h8.5a7.2 7.2 0 1 1-7.2 7.2',
  forward: 'M18.8 4.3l3.6 3.1-3.6 3.1M22 7.4h-8.5a7.2 7.2 0 1 0 7.2 7.2',
  rotate: 'M4.5 10.5v-3a3 3 0 0 1 3-3h3M17.5 4.5h3a3 3 0 0 1 3 3v3M23.5 17.5v3a3 3 0 0 1-3 3h-3M10.5 23.5h-3'
    + 'a3 3 0 0 1-3-3v-3',
  unrotate: 'M10.5 4.5v3a3 3 0 0 1-3 3h-3M23.5 10.5h-3a3 3 0 0 1-3-3v-3M17.5 23.5v-3a3 3 0 0 1 3-3h3'
    + 'M4.5 17.5h3a3 3 0 0 1 3 3v3',
};

const PhoneVideoIcon = ({ name, text }: OwnProps) => {
  return (
    <svg className={styles.svg} viewBox="0 0 28 28" aria-hidden>
      <path d={PATHS[name]} />
      {text && <text x="14" y="17.4">{text}</text>}
    </svg>
  );
};

export default memo(PhoneVideoIcon);
