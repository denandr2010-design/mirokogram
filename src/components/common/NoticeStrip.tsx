import { memo } from '../../lib/teact/teact';

import buildClassName from '../../util/buildClassName';

import Icon from './icons/Icon';

import styles from './NoticeStrip.module.scss';

type OwnProps = {
  text: string;
  action: string;
  isAtTop?: boolean;
  onAction: NoneToVoidFunction;
  onClose: NoneToVoidFunction;
};

const NoticeStrip = ({
  text, action, isAtTop, onAction, onClose,
}: OwnProps) => {
  return (
    <div className={buildClassName(styles.root, isAtTop && styles.atTop)} role="status">
      <div className={styles.text}>{text}</div>
      <button type="button" className={styles.action} onClick={onAction}>{action}</button>
      <button type="button" className={styles.close} aria-label="Закрыть" onClick={onClose}>
        <Icon name="close" />
      </button>
    </div>
  );
};

export default memo(NoticeStrip);
