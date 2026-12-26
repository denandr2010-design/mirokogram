import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { TabBarItem } from './tabBarTypes';
import { LeftColumnContent, SettingsScreens } from '../../../types';

import { selectCurrentMessageList, selectTabState } from '../../../global/selectors';
import { selectIsNewsFeedAvailable } from '../../../global/selectors/feed';
import { getIsFeatureOn, getIsPillTabBar, getShownLayout } from '../../../plugins/features';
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
  isPanelOpen?: boolean;
  isNewsAvailable?: boolean;
};

const IosTabBar = ({
  currentUserId, contentKey, settingsScreen, isChatOpen, isPanelOpen, isNewsAvailable,
}: StateProps) => {
  const { openLeftColumnContent, openSettingsScreen, openChatWithInfo } = getActions();

  useFeatures();
  const isSelecting = Boolean(useChatSelection());

  if (!getIsFeatureOn('iosUi')) return undefined;

  const isPill = getIsPillTabBar();
  const isSettings = contentKey === LeftColumnContent.Settings;
  const isChats = contentKey === LeftColumnContent.ChatList || contentKey === undefined;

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
    settings: [isSettings, () => openSettingsScreen({ screen: SettingsScreens.Main })],
    profile: [false, () => {
      openChatWithInfo({ id: currentUserId!, shouldReplaceHistory: true, isOwnProfile: true });
    }],
  };
  const tabs = getShownLayout(isPill ? 'pillOrder' : 'tabOrder').filter(({ id }) => id !== 'news' || isNewsAvailable)
    .map(({ id, icon, title }): TabBarItem => ({
      id, icon, title, isActive: states[id][0], onClick: states[id][1],
    }));

  const isRootScreen = isPill
    ? tabs.some(({ isActive }) => isActive) && (!isSettings || getIsMainSettings(settingsScreen))
    : isChats || contentKey === LeftColumnContent.Calls || contentKey === LeftColumnContent.News
      || contentKey === LeftColumnContent.Music || (isSettings && getIsMainSettings(settingsScreen));
  const isShown = isRootScreen && !isChatOpen && !isPanelOpen && !isSelecting;

  if (!isPill) return <GlassTabBar tabs={tabs} isShown={isShown} />;

  return (
    <PillTabBar
      tabs={tabs}
      isShown={isShown}
      currentUserId={currentUserId}
      onCompose={getIsFeatureOn('hideFab') ? undefined : states.contacts[1]}
    />
  );
};

function getIsMainSettings(screen?: SettingsScreens) {
  return screen === undefined || screen === SettingsScreens.Main;
}

export default memo(withGlobal(
  (global): Complete<StateProps> => {
    const { leftColumn, forumPanelChatId } = selectTabState(global);
    return {
      currentUserId: global.currentUserId,
      contentKey: leftColumn.contentKey,
      settingsScreen: leftColumn.settingsScreen,
      isChatOpen: Boolean(selectCurrentMessageList(global)),
      isPanelOpen: Boolean(forumPanelChatId),
      isNewsAvailable: selectIsNewsFeedAvailable(global),
    };
  },
)(IosTabBar));
