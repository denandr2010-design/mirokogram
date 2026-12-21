import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { IconName } from '../../../types/icons';
import { LeftColumnContent, SettingsScreens } from '../../../types';

import { selectCurrentMessageList, selectTabState } from '../../../global/selectors';
import { selectIsNewsFeedAvailable } from '../../../global/selectors/feed';
import buildClassName from '../../../util/buildClassName';
import { getIsFeatureOn } from '../../../plugins/features';
import useFeatures from './useFeatures';

import Icon from '../../common/icons/Icon';
import UnreadCounter from '../../common/UnreadCounter';

import styles from './IosTabBar.module.scss';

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

  useFeatures();

  if (!getIsFeatureOn('iosUi')) return undefined;

  const isSettings = contentKey === LeftColumnContent.Settings;
  const isChats = contentKey === LeftColumnContent.ChatList || contentKey === undefined;
  const isRootScreen = isChats || contentKey === LeftColumnContent.Calls || contentKey === LeftColumnContent.News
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

  const tabs: [icon: IconName, title: string, isActive: boolean, onClick: NoneToVoidFunction][] = [
    ['phone-filled', 'Звонки', contentKey === LeftColumnContent.Calls, () => {
      openLeftColumnContent({ contentKey: LeftColumnContent.Calls });
    }],
    ['chat-badge', 'Чаты', isChats, handleChatsClick],
    ['settings-filled', 'Настройки', isSettings, () => openSettingsScreen({ screen: SettingsScreens.Main })],
  ];
  if (isNewsAvailable) {
    tabs.splice(1, 0, ['news', 'Новости', contentKey === LeftColumnContent.News, () => {
      openLeftColumnContent({ contentKey: LeftColumnContent.News });
    }]);
  }

  return (
    <nav className={buildClassName(styles.root, isShown && styles.shown)} aria-hidden={!isShown}>
      {tabs.map(([icon, title, isActive, onClick]) => (
        <button
          key={title}
          type="button"
          className={buildClassName(styles.tab, isActive && styles.active)}
          tabIndex={isShown ? 0 : -1}
          aria-current={isActive ? 'page' : undefined}
          onClick={onClick}
        >
          <span className={styles.icon}>
            <Icon name={icon} />
            {title === 'Чаты' && <UnreadCounter />}
          </span>
          <span className={styles.title}>{title}</span>
        </button>
      ))}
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
