import type { TeactNode } from '../../../lib/teact/teact';
import { memo } from '../../../lib/teact/teact';

import type { TabWithProperties } from '../../ui/TabList';

import buildClassName from '../../../util/buildClassName';
import { getFeatureText, getIsFeatureOn } from '../../../plugins/features';
import useFeatures from '../ios/useFeatures';

import TabList from '../../ui/TabList';

import styles from './ChatFolderTabList.module.scss';

type OwnProps = {
  tabs: readonly TabWithProperties[];
  activeTab: number;
  className?: string;
  children?: TeactNode;
  onSwitchTab: (index: number) => void;
  onFileHoverOpen: (index: number) => void;
};

const ChatFolderTabList = ({
  tabs,
  activeTab,
  className,
  children,
  onSwitchTab,
  onFileHoverOpen,
}: OwnProps) => {
  const renderExtra = (tab: TabWithProperties) => {
    if (!tab.badgeCount || getIsFeatureOn('hideFolderCounters')) return undefined;
    return (
      <span className={buildClassName(styles.badge, tab.isBadgeActive && styles.badgeActive)}>
        {tab.badgeCount}
      </span>
    );
  };

  useFeatures();

  // Folders without an emoji keep their name
  const shownTabs = getFeatureText('folderTitle') === 'icon'
    ? tabs.map((tab) => (tab.emoticon ? { ...tab, title: '' } : tab)) : tabs;

  return (
    <div className={buildClassName(styles.root, 'mg-folder-tabs')}>
      <TabList
        tabs={shownTabs}
        activeTab={activeTab}
        renderExtra={renderExtra}
        className={buildClassName(styles.tabList, className)}
        onSwitchTab={onSwitchTab}
        onFileHoverOpen={onFileHoverOpen}
      />
      {children}
    </div>
  );
};

export default memo(ChatFolderTabList);
