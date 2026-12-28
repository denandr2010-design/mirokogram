import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { TabBarItem } from './tabBarTypes';
import { LeftColumnContent, RightColumnContent, SettingsScreens } from '../../../types';

import { selectCurrentMessageList, selectRightColumnContentKey, selectTabState } from '../../../global/selectors';
import { selectIsNewsFeedAvailable } from '../../../global/selectors/feed';
import {
  getHasPillTab, getIsFeatureOn, getIsPillTabBar, getPillButton, getShownLayout,
} from '../../../plugins/features';
import useFeatures from './useFeatures';

import useChatSelection from '../main/hooks/useChatSelection';

import GlassTabBar from './GlassTabBar';
import PillTabBar from './PillTabBar';

type TabState = [isActive: boolean, onClick: NoneToVoidFunction];

type StateProps = {
  currentUserId?: string;
  contentKey?: LeftColumnContent;
  settingsScreen?: SettingsScreens;
  isChatOpen?: boolean;
  isOwnProfileOpen?: boolean;
  isPanelOpen?: boolean;
  isNewsAvailable?: boolean;
};

const IosTabBar = ({
  currentUserId, contentKey, settingsScreen, isChatOpen, isOwnProfileOpen, isPanelOpen, isNewsAvailable,
}: StateProps) => {
  const { openLeftColumnContent, openSettingsScreen, openChatWithInfo, openChat } = getActions();

  useFeatures();
  const isSelecting = Boolean(useChatSelection());

  if (!getIsFeatureOn('iosUi')) return undefined;

  const isPill = getIsPillTabBar();
  const isProfile = Boolean(isOwnProfileOpen) && getHasPillTab('profile');
  const isSettings = contentKey === LeftColumnContent.Settings;
  const isChats = contentKey === LeftColumnContent.ChatList || contentKey === undefined;
  const button = getPillButton();
  // Pages without a tab of their own are opened from the settings, and only the bar leads out of them
  const isUnderSettings = isPill && ((contentKey === LeftColumnContent.Calls && !getHasPillTab('calls'))
    || (contentKey === LeftColumnContent.Music && !getHasPillTab('music') && button !== 'music'));

  function handleChatsClick() {
    if (isChats) {
      document.querySelector('#LeftColumn-main .Transition_slide-active .chat-list')
        ?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    openSettingsScreen({ screen: undefined });
    openLeftColumnContent({ contentKey: undefined });
  }

  const openContent = (key: LeftColumnContent): TabState => (
    [contentKey === key, () => openLeftColumnContent({ contentKey: key })]
  );
  const states: Record<string, TabState> = {
    calls: openContent(LeftColumnContent.Calls),
    news: openContent(LeftColumnContent.News),
    music: openContent(LeftColumnContent.Music),
    contacts: openContent(LeftColumnContent.Contacts),
    chats: [isChats, handleChatsClick],
    settings: [isSettings || isUnderSettings, () => openSettingsScreen({ screen: SettingsScreens.Main })],
    profile: [isProfile, () => {
      if (isProfile) {
        document.querySelector('#RightColumn .mg-ownPage')?.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      openChatWithInfo({ id: currentUserId!, shouldReplaceHistory: true, isOwnProfile: true });
    }],
  };
  const tabs = getShownLayout(isPill ? 'pillOrder' : 'tabOrder').filter(({ id }) => id !== 'news' || isNewsAvailable)
    .map(({ id, icon, title }): TabBarItem => {
      const [isActive, onClick] = states[id];
      if (!isProfile || id === 'profile') return { id, icon, title, isActive, onClick };

      // The profile lies over the screens of the other tabs
      return {
        id,
        icon,
        title,
        isActive: false,
        onClick: () => {
          if (!isActive) onClick();
          openChat({ id: undefined }, { forceOnHeavyAnimation: true });
        },
      };
    });

  const isMusic = button === 'music' && contentKey === LeftColumnContent.Music && !isChatOpen;

  const isRootScreen = isPill
    ? isMusic || (
      tabs.some(({ isActive }) => isActive) && (isProfile || !isSettings || getIsMainSettings(settingsScreen))
    )
    : isChats || contentKey === LeftColumnContent.Calls || contentKey === LeftColumnContent.News
      || contentKey === LeftColumnContent.Music || (isSettings && getIsMainSettings(settingsScreen));
  const isShown = isRootScreen && (!isChatOpen || isProfile) && !isPanelOpen && !isSelecting;

  if (!isPill) return <GlassTabBar tabs={tabs} isShown={isShown} />;

  return (
    <PillTabBar
      tabs={tabs}
      isShown={isShown}
      isOverProfile={isProfile}
      currentUserId={currentUserId}
      button={button}
      isButtonActive={isMusic}
      onButtonClick={button === 'music' ? states.music[1] : states.contacts[1]}
    />
  );
};

function getIsMainSettings(screen?: SettingsScreens) {
  return screen === undefined || screen === SettingsScreens.Main;
}

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const { leftColumn, forumPanelChatId, chatInfo } = selectTabState(global);
    const currentMessageList = selectCurrentMessageList(global);
    return {
      currentUserId: global.currentUserId,
      contentKey: leftColumn.contentKey,
      settingsScreen: leftColumn.settingsScreen,
      isChatOpen: Boolean(currentMessageList),
      isOwnProfileOpen: Boolean(chatInfo.isOwnProfile) && currentMessageList?.chatId === global.currentUserId
        && selectRightColumnContentKey(global, true) === RightColumnContent.ChatInfo,
      isPanelOpen: Boolean(forumPanelChatId),
      isNewsAvailable: selectIsNewsFeedAvailable(global),
    };
  },
)(IosTabBar));
