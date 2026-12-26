import { useState } from '../../../lib/teact/teact';
import { getGlobal } from '../../../global';

import type { IconName } from '../../../types/icons';

import { getMainUsername } from '../../../global/helpers';
import { selectCurrentUserId, selectUser } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import {
  type FeaturePageKey, getFeatureNumber, getFeatureText, getIsFeatureOn, getIsPillTabBar, getShownLayout,
  type ProfileTab, transformOutgoingText,
} from '../../../plugins/features';
import { MENU_MAIN_ITEMS } from '../../../plugins/layoutItems';

import useSelector from '../../../hooks/data/useSelector';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import LookBadge from '../../common/LookBadge';
import MoneyAmount from '../../common/MoneyAmount';
import LookBlocks from '../../common/profile/LookBlocks';
import LookPage from '../../common/profile/LookPage';
import LookVideo from '../../common/profile/LookVideo';
import Wallpaper from '../../common/Wallpaper';
import Island from '../../gili/layout/Island';
import Row, { RowDividerInset } from '../../gili/layout/Row';
import TabIcon from '../ios/TabIcon';

import styles from './FeaturePreview.module.scss';

type OwnProps = {
  page: FeaturePageKey;
  tab: ProfileTab;
  onSelect: (key: string) => void;
};

type ListRow = { name: string; text: string; time: string; count?: number; isMuted?: boolean; color: string };

// `undefined` is the field itself
const COMPOSER_LAYOUTS: Record<string, (IconName | undefined)[]> = {
  '': ['attach', undefined, 'microphone'],
  mirror: ['microphone', undefined, 'attach'],
  right: [undefined, 'attach', 'microphone'],
  left: ['microphone', 'attach', undefined],
};
const RARE_MENU_ITEMS = ['edit', 'download', 'plugins', 'report'];
const LIST_ROWS: ListRow[] = [
  {
    name: 'Miroko', text: 'Новая версия уже на сайте, обновись и посмотри, как теперь ездят чаты',
    time: '02:41',
    count: 3,
    color: '#8a76ff',
  },
  {
    name: 'Флудилка',
    text: 'Го играть вечером, кто с нами?',
    time: '01:15', count: 105, isMuted: true, color: '#34c759',
  },
];
const BUBBLE_FEATURES: Partial<Record<FeaturePageKey, string>> = {
  look: 'bubbleRadius', fonts: 'font', chats: 'doubleTap', privacy: 'streamer', send: 'replacements',
};
const SAMPLE_OUTGOING = 'спс, буду к восьми.';

const FOLDERS: [emoji: string, title: string, count?: number][] = [
  ['💬', 'Все', 105], ['👤', 'Чаты'], ['⭐️', 'Miroko', 2],
];

// Follows the settings below it at once. Reads them on every render, as the screen redraws it after each change
const FeaturePreview = ({ page, tab, onSelect }: OwnProps) => {
  const currentUserId = useSelector(selectCurrentUserId);
  const currentUser = currentUserId ? selectUser(getGlobal(), currentUserId) : undefined;
  const [isShifted, setIsShifted] = useState(false);
  const isStreamer = getIsFeatureOn('streamer');

  function renderBubble(text: React.ReactNode, time: string, isOwn?: boolean, extra?: React.ReactNode) {
    const radius = getFeatureNumber('bubbleRadius', 15);
    const tail = getIsFeatureOn('noTails') ? radius : 4;
    const meta = [
      getIsFeatureOn('seconds') ? `${time}:07` : time, getIsFeatureOn('showMessageId') ? '1024' : undefined,
    ].filter(Boolean).join(' · ');
    return (
      <div
        className={buildClassName(styles.bubble, isOwn && styles.own, getIsFeatureOn('wideMessages') && styles.wide)}
        data-feature={BUBBLE_FEATURES[page]}
        style={`border-radius: ${isOwn
          ? `${radius}px ${radius}px ${tail}px ${radius}px` : `${radius}px ${radius}px ${radius}px ${tail}px`}`}
      >
        {extra}
        <span className={isStreamer ? styles.blurred : undefined}>{text}</span>
        <span className={styles.meta}>
          {!isOwn && page === 'chats' && !getIsFeatureOn('hideViews') && (
            <span data-feature="hideViews">
              <Icon name="eye" />
              {'1.2K '}
            </span>
          )}
          {!getIsFeatureOn('hideMessageTime') && <span data-feature="seconds">{meta}</span>}
          {isOwn && <Icon name="message-read" />}
        </span>
      </div>
    );
  }

  function renderAvatar(name: string, color: string) {
    return (
      <div
        className={buildClassName(styles.avatar, isStreamer && styles.blurred)}
        data-feature={page === 'chats' ? 'hideGroupAvatars' : 'avatarRadius'}
        style={`background: ${color}; border-radius: ${getFeatureNumber('avatarRadius', 50)}%`}
      >
        {name[0]}
      </div>
    );
  }

  function renderHeader() {
    return (
      <div className={styles.header}>
        <span className={buildClassName(styles.title, styles.glass)}>Флудилка</span>
        {getShownLayout('headerOrder').map(({ id, icon, shownBy }) => (
          <span
            key={id}
            className={buildClassName(styles.round, styles.glass)}
            data-feature={shownBy || 'headerOrder'}
          >
            <Icon name={icon} />
          </span>
        ))}
      </div>
    );
  }

  function renderChat() {
    return (
      <>
        {page === 'chats' && renderHeader()}
        {page === 'chats' && !getIsFeatureOn('hideDates') && (
          <div className={styles.date} data-feature="hideDates">Сегодня</div>
        )}
        <div className={styles.incoming}>
          {!getIsFeatureOn('hideGroupAvatars') && renderAvatar('Самир', '#ff8a5c')}
          {renderBubble(
            <>
              Доброе утро! Билет стоит
              {' '}
              {getIsFeatureOn('money') ? <MoneyAmount text="$10" amount={10} currency="USD" /> : '$10'}
            </>, '23:11', undefined, (
              <span className={buildClassName(styles.name, isStreamer && styles.blurred)}>
                Самир
                {page === 'chats' && !getIsFeatureOn('hideRanks') && (
                  <span className={styles.rank} data-feature="hideRanks">админ</span>
                )}
              </span>
            ),
          )}
        </div>
        {renderBubble('Берём, в Токио уже утро 😎', '23:26', true)}
        {page === 'chats' && !getIsFeatureOn('hideReactions') && (
          <div className={styles.reaction} data-feature="hideReactions">👍 2</div>
        )}
      </>
    );
  }

  function renderDeleted() {
    const isKept = getIsFeatureOn('keepDeleted');
    const isOpaque = getIsFeatureOn('deletedOpaque');
    return (
      <>
        {renderBubble('Давай в семь', '20:10', true)}
        {isKept && (
          <div className={isOpaque ? undefined : styles.deleted} data-feature="keepDeleted">
            {renderBubble(
              <>
                Не могу, я у Самира
                {' '}
                <span
                  className={buildClassName(styles.mark, getIsFeatureOn('deletedMarkRed') && 'mg-deletedMark')}
                  data-feature="deletedMark"
                >
                  {getFeatureText('deletedMark').trim() || 'удалено'}
                </span>
              </>, '20:12',
            )}
          </div>
        )}
        {isKept && getIsFeatureOn('quoteDeleted') && renderBubble(
          <>
            <span className={styles.quote} data-feature="quoteDeleted">Не могу, я у Самира</span>
            А я видел 👀
          </>, '20:13', true,
        )}
        {renderBubble(<span data-feature="saveEdits">Ладно, в восемь · изменено</span>, '20:14')}
      </>
    );
  }

  function renderFonts() {
    return (
      <>
        {renderBubble('Как тебе новый шрифт? Съешь ещё этих мягких булок', '23:08')}
        {renderBubble('The quick brown fox 0123456789', '23:09', true)}
      </>
    );
  }

  function renderListRow(row: ListRow) {
    const isOneLine = getFeatureText('chatLines') === 'one';
    return (
      <div key={row.name} className={styles.row}>
        <div className={styles.rowAvatar}>
          {renderAvatar(row.name, row.color)}
          {!row.isMuted && !getIsFeatureOn('hideOnlineDots') && (
            <span className={styles.online} data-feature="hideOnlineDots" />
          )}
        </div>
        <div className={buildClassName(styles.rowText, !getIsFeatureOn('hideDividers') && styles.divided)}>
          <div className={buildClassName(styles.rowName, isStreamer && styles.blurred)}>
            {row.name}
            {!row.isMuted && !getIsFeatureOn('hideVerified') && (
              <span data-feature="hideVerified"><Icon name="check-filled" className={styles.verified} /></span>
            )}
          </div>
          {!getIsFeatureOn('hidePreview') && (
            <div
              className={buildClassName(styles.rowMessage, isOneLine && styles.oneLine)}
              data-feature="chatLines"
            >
              {row.text}
            </div>
          )}
        </div>
        <div className={styles.rowMeta}>
          <span>
            {!row.isMuted && !getIsFeatureOn('hideTicks') && (
              <span data-feature="hideTicks"><Icon name="message-read" /></span>
            )}
            {!getIsFeatureOn('hideChatTime') && <span data-feature="hideChatTime">{row.time}</span>}
          </span>
          {Boolean(row.count) && !(row.isMuted && getIsFeatureOn('hideMutedBadges')) && (
            <span
              className={buildClassName(styles.badge, row.isMuted && styles.muted)}
              data-feature="hideMutedBadges"
            >
              {row.count}
            </span>
          )}
        </div>
      </div>
    );
  }

  function renderList() {
    return (
      <div className={styles.list}>
        {!getIsFeatureOn('hideFolders') && renderFolders()}
        {LIST_ROWS.map(renderListRow)}
        {renderTabBar()}
      </div>
    );
  }

  function renderFolders() {
    const content = getFeatureText('folderTitle');
    const style = getFeatureText('folderStyle');
    const size = getFeatureText('folderSize');
    return (
      <div
        className={buildClassName(
          styles.folders,
          style === 'separate' && styles.separateFolders,
          style === 'line' && styles.lineFolders,
          size === 'small' && styles.smallFolders,
          size === 'large' && styles.largeFolders,
        )}
      >
        {FOLDERS.map(([emoji, title, count], index) => (
          <span
            key={title}
            className={index ? undefined : styles.folder}
            data-feature={page === 'folders' ? 'folderStyle' : undefined}
          >
            {content && <span data-feature="folderTitle">{emoji}</span>}
            {content !== 'icon' && title}
            {Boolean(count) && !getIsFeatureOn('hideFolderCounters') && (
              <span className={styles.folderCount} data-feature="hideFolderCounters">{count}</span>
            )}
          </span>
        ))}
      </div>
    );
  }

  function renderFoldersPage() {
    return (
      <div className={styles.list}>
        {!getIsFeatureOn('hideFolders') && renderFolders()}
        {renderListRow(LIST_ROWS[0])}
      </div>
    );
  }

  function renderPillBar() {
    return (
      <div className={styles.pillBar}>
        {getShownLayout('pillOrder').map(({ id }) => (
          <div
            key={id}
            className={buildClassName(styles.pillTab, id === 'chats' && styles.activePill)}
            data-feature="pillOrder"
          >
            <TabIcon className={styles.pillIcon} name={id} />
          </div>
        ))}
      </div>
    );
  }

  function renderTabBar() {
    if (getIsPillTabBar()) return renderPillBar();
    return (
      <div className={buildClassName(styles.tabBar, styles.glass)}>
        {getShownLayout('tabOrder').map(({ id, icon, title }) => (
          <div
            key={id}
            className={buildClassName(styles.tab, id === 'chats' && styles.activeTab)}
            data-feature={page === 'look' ? 'iconSet' : 'tabOrder'}
          >
            <Icon name={icon} />
            {!getIsFeatureOn('hideTabLabels') && <span>{title}</span>}
          </div>
        ))}
      </div>
    );
  }

  function renderMotion() {
    return (
      <button type="button" className={styles.motion} onClick={() => setIsShifted(!isShifted)}>
        <span className={styles.screenBehind}>Список чатов</span>
        <span
          className={buildClassName(
            styles.screen, isShifted && styles.shifted, getFeatureText('screenMotion') === 'fade' && styles.fading,
          )}
        >
          Нажми — экран переедет с этой скоростью
        </span>
      </button>
    );
  }

  function renderMenu() {
    const isGrouped = getIsFeatureOn('menuGroup');
    const items = getShownLayout('menuOrder').filter(({ id }) => !RARE_MENU_ITEMS.includes(id));
    const mainItems = items.filter(({ id }) => MENU_MAIN_ITEMS.includes(id));
    const surface = getIsFeatureOn('menuSolid') ? styles.solid : styles.glass;
    return (
      <>
        {!getIsFeatureOn('hideMenuReactions') && (
          <div className={buildClassName(styles.reactions, surface)} data-feature="hideMenuReactions">👍 ❤️ 🔥 😂 👏</div>
        )}
        {(getIsFeatureOn('menuDim') || getIsFeatureOn('menuBlur')) && (
          <div
            className={buildClassName(
              getIsFeatureOn('menuDim') && styles.darkness, getIsFeatureOn('menuBlur') && styles.smear,
            )}
            data-feature="menuBlur"
          />
        )}
        <div className={styles.message} data-feature="menuDim">
          {renderBubble('Всё в одном месте', '00:00')}
        </div>
        <div className={buildClassName(styles.menu, surface, getIsFeatureOn('bigMenu') && styles.bigMenu)}>
          {(isGrouped ? items.filter((item) => !mainItems.includes(item)) : items).map(({
            id, icon, title, shownBy, hiddenBy,
          }) => renderMenuItem(icon, title, shownBy || hiddenBy || 'menuOrder'))}
        </div>
        {isGrouped && (
          <div className={buildClassName(styles.actions, surface)} data-feature="menuGroup">
            {mainItems.map(({ icon }) => <Icon key={icon} name={icon} />)}
          </div>
        )}
      </>
    );
  }

  function renderMenuItem(icon: IconName, title: string, key: string) {
    return (
      <div key={title} className={styles.menuItem} data-feature={key}>
        <Icon name={icon} />
        {title}
      </div>
    );
  }

  function renderProfile() {
    const hasOwnBubble = getIsFeatureOn('ownBubbles');
    const ownName = [currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ');
    const card = (
      <div className={buildClassName(styles.profile, 'mg-ownProfile mg-ownBanner')} data-feature="profileBanner">
        <LookVideo kind="banner" />
        <div data-feature="avatarRing">
          <Avatar peer={currentUser} size="jumbo" className={styles.profileAvatar} />
        </div>
        <div className={buildClassName(styles.profileName, 'fullName', 'mg-ownName')} data-feature="nameStyle">
          {ownName}
        </div>
        <div className={buildClassName(styles.profileStatus, 'status')}>в сети</div>
      </div>
    );

    const row = (
      <div className={buildClassName(styles.lookRow, 'mg-ownProfile mg-ownRow')} data-feature="rowBanner">
        <Avatar peer={currentUser} size="large" />
        <div className={styles.lookRowText}>
          <div className={styles.lookRowTitle}>
            <span className="mg-ownName">{ownName}</span>
            {currentUser && <LookBadge userId={currentUser.id} />}
          </div>
          <div className={styles.lookRowMessage}>Так меня видят в списке чатов</div>
        </div>
      </div>
    );

    if (tab === 'back' || tab === 'blocks') {
      return (
        <div className={buildClassName(styles.page, 'no-scrollbar', 'mg-ownPage')}>
          <LookPage />
          {tab === 'back' && card}
          {tab === 'back' && row}
          <Island className={styles.pageBlocks} data-feature="blockFill">
            <LookBlocks
              isOwn
              rows={{
                username: renderSampleRow(`@${getMainUsername(currentUser!) || 'username'}`, 'Имя пользователя'),
                bio: renderSampleRow('Так выглядят строки профиля', 'О себе'),
              }}
            />
          </Island>
        </div>
      );
    }

    return (
      <>
        {card}
        {row}
        {tab === 'avatar' && (
          <div className={styles.incoming}>
            <Avatar peer={currentUser} size="small" />
            {renderBubble('А так в группах и в шапке чата', '18:20')}
          </div>
        )}
        {tab !== 'avatar' && (
          <div
            className={buildClassName(styles.bubble, styles.own, styles.sample, hasOwnBubble && 'mg-previewOwn')}
            data-feature="bubbleStyle"
          >
            Так выглядят мои сообщения
          </div>
        )}
      </>
    );
  }

  function renderSampleRow(title: string, subtitle: string) {
    return <Row title={title} subtitle={subtitle} dividerInset={RowDividerInset.Edge} isStatic />;
  }

  function renderField() {
    return (
      <div
        key="field"
        className={buildClassName(styles.input, styles.glass, getIsFeatureOn('emojiLeft') && styles.emojiFirst)}
      >
        <span className={styles.inputText}>{getIsFeatureOn('smartInput') ? '2*(5+9)=' : SAMPLE_OUTGOING}</span>
        {!getIsFeatureOn('hideEmojiButton') && <span data-feature="emojiLeft"><Icon name="smile" /></span>}
      </div>
    );
  }

  function renderInput() {
    return (
      <>
        {renderBubble(transformOutgoingText(SAMPLE_OUTGOING), '18:20', true)}
        {getIsFeatureOn('smartInput') && (
          <div className={buildClassName(styles.hint, styles.glass)} data-feature="smartInput">28</div>
        )}
        <div className={styles.composer}>
          {(COMPOSER_LAYOUTS[getFeatureText('composerLayout')] || COMPOSER_LAYOUTS['']).map((icon) => (icon ? (
            <span key={icon} className={buildClassName(styles.round, styles.glass)} data-feature="composerLayout">
              <Icon name={icon} />
            </span>
          ) : renderField()))}
        </div>
      </>
    );
  }

  function renderAi() {
    return (
      <>
        {renderBubble('See you at the station at eight', '19:02')}
        <div className={buildClassName(styles.hint, styles.glass)} data-feature="translateTo">
          <Icon name={getFeatureText('translator') === 'ai' ? 'ai' : 'language'} />
          {' '}
          Встретимся на вокзале в восемь
        </div>
      </>
    );
  }

  const pageRenderers: Partial<Record<FeaturePageKey, () => React.ReactNode>> = {
    profile: renderProfile,
    motion: renderMotion,
    fonts: renderFonts,
    list: renderList,
    folders: renderFoldersPage,
    menu: renderMenu,
    messages: renderDeleted,
    send: renderInput,
    ai: renderAi,
  };

  function handleClick(e: React.MouseEvent<HTMLDivElement>) {
    const key = (e.target as HTMLElement).closest<HTMLElement>('[data-feature]')?.dataset.feature;
    if (key) onSelect(key);
  }

  return (
    <Wallpaper className={styles.root} isStatic>
      <div className={styles.content} onClick={handleClick}>
        {(pageRenderers[page] || renderChat)()}
        {page === 'look' && renderTabBar()}
      </div>
    </Wallpaper>
  );
};

export default FeaturePreview;
