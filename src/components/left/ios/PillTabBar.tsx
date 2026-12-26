import { memo, useMemo, useRef } from '../../../lib/teact/teact';
import { getGlobal } from '../../../global';

import type { TabBarItem } from './tabBarTypes';

import { selectUser } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import buildStyle from '../../../util/buildStyle';
import { getFeatureNumber, PILL_FILL_DEFAULT } from '../../../plugins/features';
import { REM } from '../../common/helpers/mediaDimensions';
import { buildGeometry, BUTTON_GAP, BUTTON_SIZE } from './pillGeometry';
import usePillMotion from './usePillMotion';

import useWindowSize from '../../../hooks/window/useWindowSize';

import Avatar from '../../common/Avatar';
import UnreadCounter from '../../common/UnreadCounter';
import TabIcon from './TabIcon';

import styles from './PillTabBar.module.scss';

type OwnProps = {
  tabs: TabBarItem[];
  isShown: boolean;
  currentUserId?: string;
  onCompose?: NoneToVoidFunction;
};

const UNIT = REM / 16;
const SIDE_MARGIN = 24;
const AVATAR_SIZE = 24;

const PillTabBar = ({
  tabs, isShown, currentUserId, onCompose,
}: OwnProps) => {
  const rootRef = useRef<HTMLElement>();
  const { width: windowWidth } = useWindowSize();

  const count = tabs.length;
  const hasButton = Boolean(onCompose);
  const geometry = useMemo(() => (
    buildGeometry(count, windowWidth / UNIT - SIDE_MARGIN - (hasButton ? BUTTON_SIZE + BUTTON_GAP : 0))
  ), [count, hasButton, windowWidth]);

  const activeIndex = tabs.findIndex(({ isActive }) => isActive);
  const isButtonShown = hasButton && tabs[activeIndex]?.id === 'chats';

  usePillMotion({
    rootRef,
    geometry,
    unit: UNIT,
    activeIndex,
    withButton: isButtonShown,
    onSelect: (index) => tabs[index].onClick(),
  });

  const currentUser = currentUserId ? selectUser(getGlobal(), currentUserId) : undefined;

  return (
    <nav
      ref={rootRef}
      className={buildClassName('ios-tab-bar', styles.root, isShown && styles.shown)}
      style={buildStyle(
        `width: ${geometry.width * UNIT}px`,
        `--pill-fill: ${getFeatureNumber('pillFill', PILL_FILL_DEFAULT)}%`,
      )}
      aria-hidden={!isShown}
    >
      <div className={styles.stage} data-stage>
        <div className={styles.glass} />
        <div className={styles.drop} data-drop />
        <div className={styles.pill} data-pill />
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={styles.tab}
            data-tab
            tabIndex={isShown ? 0 : -1}
            aria-label={tab.title}
            aria-current={tab.isActive ? 'page' : undefined}
            // Fingers and the mouse are served by the pill, this is for the keyboard and screen readers
            onClick={(e) => { if (!e.detail) tab.onClick(); }}
          >
            {tab.id === 'profile' && currentUser ? (
              <Avatar peer={currentUser} size={AVATAR_SIZE} />
            ) : (
              <>
                <span data-icon className={styles.iconLayer}><TabIcon className={styles.icon} name={tab.id} /></span>
                <span data-selected-icon className={buildClassName(styles.iconLayer, styles.dark)}>
                  <TabIcon className={styles.icon} name={tab.id} />
                </span>
              </>
            )}
            {tab.id === 'chats' && <UnreadCounter />}
          </button>
        ))}
        {hasButton && (
          <button
            type="button"
            className={buildClassName(styles.compose, isButtonShown && styles.ready)}
            data-compose
            tabIndex={isShown && isButtonShown ? 0 : -1}
            aria-label="Написать сообщение"
            onClick={onCompose}
          >
            <span data-compose-icon className={styles.composeIcon}>
              <TabIcon className={styles.icon} name="compose" />
            </span>
          </button>
        )}
      </div>
    </nav>
  );
};

export default memo(PillTabBar);
