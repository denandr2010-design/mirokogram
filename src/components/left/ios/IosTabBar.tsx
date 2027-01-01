import {
  memo, onFullyIdle, useEffect, useMemo, useState,
} from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import type { MusicSection } from '../../../plugins/music/section';
import type { TabBarItem } from './tabBarTypes';
import { LeftColumnContent, RightColumnContent, SettingsScreens } from '../../../types';

import { selectCurrentMessageList, selectRightColumnContentKey, selectTabState } from '../../../global/selectors';
import { selectIsNewsFeedAvailable } from '../../../global/selectors/feed';
import {
  getHasPillTab, getIsFeatureOn, getIsPillTabBar, getPillButton, getShownLayout,
} from '../../../plugins/features';
import { getMusicSection, openMusicSection, subscribeToMusicSection } from '../../../plugins/music/section';
import { fetchRecentCalls } from './recentCallsCache';
import { noteTabSwitch } from './tabSwitch';
import useFeatures from './useFeatures';

import useChatSelection from '../main/hooks/useChatSelection';

import GlassTabBar from './GlassTabBar';
import PillTabBar from './PillTabBar';

// Wider than usual, as there are only three
const MUSIC_TAB_WIDTH = 58;

type TabState = [isActive: boolean, onClick: NoneToVoidFunction];

type StateProps = {
  currentUserId?: string;
  contentKey?: LeftColumnContent;
  settingsScreen?: SettingsScreens;
  isChatOpen?: boolean;
  isOwnProfileOpen?: boolean;
  isPanelOpen?: boolean;
  isNewsAvailable?: boolean;
  isSynced?: boolean;
};

const IosTabBar = ({
  currentUserId, contentKey, settingsScreen, isChatOpen, isOwnProfileOpen, isPanelOpen, isNewsAvailable,
  isSynced,
}: StateProps) => {
  const { openLeftColumnContent, openSettingsScreen, openChatWithInfo, openChat } = getActions();

  useFeatures();
  const isSelecting = Boolean(useChatSelection());
  const musicTabs = useMusicTabs();

  const hasCallsTab = getIsFeatureOn('iosUi')
    && getShownLayout(getIsPillTabBar() ? 'pillOrder' : 'tabOrder').some(({ id }) => id === 'calls');
  useEffect(() => {
    if (!isSynced || !hasCallsTab) return;
    onFullyIdle(() => {
      fetchRecentCalls().catch(() => undefined);
    });
  }, [isSynced, hasCallsTab]);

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
    noteTabSwitch();
    openSettingsScreen({ screen: undefined });
    openLeftColumnContent({ contentKey: undefined });
  }

  const openContent = (key: LeftColumnContent): TabState => [contentKey === key, () => {
    noteTabSwitch();
    openLeftColumnContent({ contentKey: key });
  }];
  const states: Record<string, TabState> = {
    calls: openContent(LeftColumnContent.Calls),
    news: openContent(LeftColumnContent.News),
    music: openContent(LeftColumnContent.Music),
    contacts: openContent(LeftColumnContent.Contacts),
    chats: [isChats, handleChatsClick],
    settings: [isSettings || isUnderSettings, () => {
      noteTabSwitch();
      openSettingsScreen({ screen: SettingsScreens.Main });
    }],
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

  // The music has a bar of its own, which stands in the place of the usual one
  const isMusic = contentKey === LeftColumnContent.Music;

  const isRootScreen = isPill
    ? (isMusic && !isProfile) || (
      tabs.some(({ isActive }) => isActive) && (isProfile || !isSettings || getIsMainSettings(settingsScreen))
    )
    : isChats || contentKey === LeftColumnContent.Calls || contentKey === LeftColumnContent.News
      || contentKey === LeftColumnContent.Music || (isSettings && getIsMainSettings(settingsScreen));
  const isShown = isRootScreen && (!isChatOpen || isProfile) && !isPanelOpen && !isSelecting;

  const isMusicBar = isMusic && !isProfile;

  if (!isPill) {
    return <GlassTabBar key={isMusicBar ? 'music' : 'main'} tabs={isMusicBar ? musicTabs : tabs} isShown={isShown} />;
  }

  return (
    <>
      <PillTabBar
        key="main"
        tabs={tabs}
        isShown={isShown}
        isReplaced={isMusicBar}
        isOverProfile={isProfile}
        currentUserId={currentUserId}
        button={button}
        onButtonClick={button === 'music' ? states.music[1] : states.contacts[1]}
      />
      <PillTabBar
        key="music"
        tabs={musicTabs}
        isShown={isShown}
        isReplaced={!isMusicBar}
        isFromButton
        isDark={getMusicSection() === 'wave'}
        maxTabWidth={MUSIC_TAB_WIDTH}
      />
    </>
  );
};

function useMusicTabs(): TabBarItem[] {
  const { openLeftColumnContent } = getActions();
  const [section, setSection] = useState<MusicSection>(getMusicSection);

  useEffect(() => subscribeToMusicSection(() => setSection(getMusicSection())), []);

  return useMemo(() => [
    {
      id: 'wave', icon: 'music', title: 'Волна', isActive: section === 'wave', onClick: () => openMusicSection('wave'),
    },
    {
      id: 'liked',
      icon: 'heart-outline',
      title: 'Понравившиеся',
      isActive: section === 'liked',
      onClick: () => openMusicSection('liked'),
    },
    {
      id: 'exit',
      icon: 'logout',
      title: 'Выход',
      isActive: false,
      onClick: () => {
        noteTabSwitch();
        openLeftColumnContent({ contentKey: undefined });
      },
    },
  ], [section]);
}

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
      isSynced: global.isSynced,
    };
  },
)(IosTabBar));
