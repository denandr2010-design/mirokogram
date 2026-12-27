import { memo, useEffect, useMemo, useRef, useState } from '../../../lib/teact/teact';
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
  isOverProfile?: boolean;
  currentUserId?: string;
  button?: 'music' | 'compose';
  isButtonActive?: boolean;
  onButtonClick: NoneToVoidFunction;
};

const UNIT = REM / 16;
const SIDE_MARGIN = 24;
const AVATAR_SIZE = 24;
const SLIDE_DURATION = 600;

const PillTabBar = ({
  tabs, isShown, isOverProfile, currentUserId, button, isButtonActive, onButtonClick,
}: OwnProps) => {
  const rootRef = useRef<HTMLElement>();
  const { width: windowWidth } = useWindowSize();

  const count = tabs.length;
  const hasButton = Boolean(button);
  const geometry = useMemo(() => (
    buildGeometry(count, windowWidth / UNIT - SIDE_MARGIN - (hasButton ? BUTTON_SIZE + BUTTON_GAP : 0))
  ), [count, hasButton, windowWidth]);

  const activeIndex = tabs.findIndex(({ isActive }) => isActive);
  const isButtonShown = hasButton && (isButtonActive || tabs[activeIndex]?.id === 'chats');

  usePillMotion({
    rootRef,
    geometry,
    unit: UNIT,
    activeIndex,
    isButtonActive,
    withButton: isButtonShown,
    onSelect: (index) => tabs[index].onClick(),
  });

  // The profile slides away under the bar
  const [isRaised, setIsRaised] = useState(false);
  useEffect(() => {
    if (isOverProfile) {
      setIsRaised(true);
      return undefined;
    }
    const timeout = window.setTimeout(() => setIsRaised(false), SLIDE_DURATION);
    return () => window.clearTimeout(timeout);
  }, [isOverProfile]);

  const currentUser = currentUserId ? selectUser(getGlobal(), currentUserId) : undefined;

  return (
    <nav
      ref={rootRef}
      className={buildClassName('ios-tab-bar', styles.root, isShown && styles.shown)}
      style={buildStyle(
        `width: ${geometry.width * UNIT}px`,
        `--pill-fill: ${getFeatureNumber('pillFill', PILL_FILL_DEFAULT)}%`,
      )}
      data-over-profile={isOverProfile || isRaised || undefined}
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
            aria-label={button === 'music' ? 'Музыка' : 'Написать сообщение'}
            aria-current={isButtonActive ? 'page' : undefined}
            onClick={onButtonClick}
          >
            <span data-button-fill className={styles.buttonFill} />
            <span data-compose-icon className={styles.composeIcon}>
              <span data-button-light className={styles.iconLayer}>
                <TabIcon className={styles.icon} name={button} />
              </span>
              <span data-button-dark className={buildClassName(styles.iconLayer, styles.dark)}>
                <TabIcon className={styles.icon} name={button} />
              </span>
            </span>
          </button>
        )}
      </div>
    </nav>
  );
};

export default memo(PillTabBar);
