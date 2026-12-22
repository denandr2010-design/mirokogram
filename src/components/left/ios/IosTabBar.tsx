import { memo, useRef } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { IconName } from '../../../types/icons';
import { LeftColumnContent, SettingsScreens } from '../../../types';

import { selectCurrentMessageList, selectTabState } from '../../../global/selectors';
import { selectIsNewsFeedAvailable } from '../../../global/selectors/feed';
import buildClassName from '../../../util/buildClassName';
import { compact } from '../../../util/iteratees';
import { getIsFeatureOn } from '../../../plugins/features';
import useFeatures from './useFeatures';
import useGlassLens from './useGlassLens';

import Icon from '../../common/icons/Icon';
import UnreadCounter from '../../common/UnreadCounter';

import styles from './IosTabBar.module.scss';

type Tab = [icon: IconName, title: string, isActive: boolean, onClick: NoneToVoidFunction];

type StateProps = {
  contentKey?: LeftColumnContent;
  settingsScreen?: SettingsScreens;
  isChatOpen?: boolean;
  isPanelOpen?: boolean;
  isNewsAvailable?: boolean;
};

const IosTabBar = ({
  contentKey, settingsScreen, isChatOpen, isPanelOpen, isNewsAvailable,
}: StateProps) => {
  const { openLeftColumnContent, openSettingsScreen } = getActions();

  const rootRef = useRef<HTMLElement>();
  const rowRef = useRef<HTMLDivElement>();
  const lensRef = useRef<HTMLDivElement>();
  const innerRef = useRef<HTMLDivElement>();

  useFeatures();

  const isEnabled = getIsFeatureOn('iosUi');
  const isSettings = contentKey === LeftColumnContent.Settings;
  const isChats = contentKey === LeftColumnContent.ChatList || contentKey === undefined;
  const isRootScreen = isChats || contentKey === LeftColumnContent.Calls || contentKey === LeftColumnContent.News
    || contentKey === LeftColumnContent.Music
    || (isSettings && (settingsScreen === undefined || settingsScreen === SettingsScreens.Main));
  const isShown = isRootScreen && !isChatOpen && !isPanelOpen;

  function handleChatsClick() {
    if (isChats) {
      document.querySelector('#LeftColumn-main .Transition_slide-active .chat-list')
        ?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    openSettingsScreen({ screen: undefined });
    openLeftColumnContent({ contentKey: undefined });
  }

  const allTabs: (Tab | undefined)[] = [
    getIsFeatureOn('hideCallsTab') ? undefined
      : ['phone-filled', 'Звонки', contentKey === LeftColumnContent.Calls, () => {
        openLeftColumnContent({ contentKey: LeftColumnContent.Calls });
      }],
    !isNewsAvailable || getIsFeatureOn('hideNewsTab') ? undefined
      : ['news', 'Новости', contentKey === LeftColumnContent.News, () => {
        openLeftColumnContent({ contentKey: LeftColumnContent.News });
      }],
    getIsFeatureOn('hideMusicTab') ? undefined
      : ['music', 'Музыка', contentKey === LeftColumnContent.Music, () => {
        openLeftColumnContent({ contentKey: LeftColumnContent.Music });
      }],
    ['chat-badge', 'Чаты', isChats, handleChatsClick],
    ['settings-filled', 'Настройки', isSettings, () => openSettingsScreen({ screen: SettingsScreens.Main })],
  ];
  const tabs = compact(allTabs);

  const activeIndex = tabs.findIndex(([, , isActive]) => isActive);

  useGlassLens({
    rootRef, rowRef, lensRef, innerRef, count: tabs.length, activeIndex, isDisabled: !isEnabled,
    onSelect: (index) => tabs[index][3](),
  });

  if (!isEnabled) return undefined;

  function renderTab([icon, title]: Tab) {
    return (
      <>
        <span className={styles.icon}>
          <Icon name={icon} />
          {icon === 'chat-badge' && <UnreadCounter />}
        </span>
        <span className={styles.title}>{title}</span>
      </>
    );
  }

  return (
    <nav
      ref={rootRef}
      className={buildClassName('ios-tab-bar', styles.root, isShown && styles.shown)}
      aria-hidden={!isShown}
    >
      <div className={styles.glass} />
      <div ref={rowRef} className={styles.row}>
        {tabs.map((tab, index) => (
          <button
            key={tab[1]}
            type="button"
            className={styles.tab}
            tabIndex={isShown ? 0 : -1}
            aria-current={index === activeIndex ? 'page' : undefined}
            // Fingers and the mouse are served by the lens, this is for the keyboard and screen readers
            onClick={(e) => { if (!e.detail) tab[3](); }}
          >
            {renderTab(tab)}
          </button>
        ))}
      </div>
      <div ref={lensRef} className={styles.lens} style={`width: calc((100% - 0.375rem) / ${tabs.length})`} aria-hidden>
        <div ref={innerRef} className={styles.lensInner} style={`width: ${tabs.length * 100}%`}>
          {tabs.map((tab) => <span key={tab[1]} className={styles.tab}>{renderTab(tab)}</span>)}
        </div>
      </div>
    </nav>
  );
};

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const { leftColumn, forumPanelChatId } = selectTabState(global);
    return {
      contentKey: leftColumn.contentKey,
      settingsScreen: leftColumn.settingsScreen,
      isChatOpen: Boolean(selectCurrentMessageList(global)),
      isPanelOpen: Boolean(forumPanelChatId),
      isNewsAvailable: selectIsNewsFeedAvailable(global),
    };
  },
)(IosTabBar));
