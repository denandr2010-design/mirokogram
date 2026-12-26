import { memo, useRef } from '../../../lib/teact/teact';

import type { TabBarItem } from './tabBarTypes';

import buildClassName from '../../../util/buildClassName';
import useGlassLens from './useGlassLens';

import Icon from '../../common/icons/Icon';
import UnreadCounter from '../../common/UnreadCounter';

import styles from './GlassTabBar.module.scss';

type OwnProps = {
  tabs: TabBarItem[];
  isShown: boolean;
};

const GlassTabBar = ({ tabs, isShown }: OwnProps) => {
  const rootRef = useRef<HTMLElement>();
  const rowRef = useRef<HTMLDivElement>();
  const lensRef = useRef<HTMLDivElement>();
  const innerRef = useRef<HTMLDivElement>();

  const activeIndex = tabs.findIndex(({ isActive }) => isActive);

  useGlassLens({
    rootRef, rowRef, lensRef, innerRef, count: tabs.length, activeIndex,
    onSelect: (index) => tabs[index].onClick(),
  });

  function renderTab({ icon, title }: TabBarItem) {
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
      <div className={buildClassName('ios-tab-glass', styles.glass)} />
      <div ref={rowRef} className={styles.row}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            className={styles.tab}
            tabIndex={isShown ? 0 : -1}
            aria-current={index === activeIndex ? 'page' : undefined}
            // Fingers and the mouse are served by the lens, this is for the keyboard and screen readers
            onClick={(e) => { if (!e.detail) tab.onClick(); }}
          >
            {renderTab(tab)}
          </button>
        ))}
      </div>
      <div ref={lensRef} className={styles.lens} style={`width: calc((100% - 0.375rem) / ${tabs.length})`} aria-hidden>
        <div ref={innerRef} className={styles.lensInner} style={`width: ${tabs.length * 100}%`}>
          {tabs.map((tab) => <span key={tab.id} className={styles.tab}>{renderTab(tab)}</span>)}
        </div>
      </div>
    </nav>
  );
};

export default memo(GlassTabBar);
