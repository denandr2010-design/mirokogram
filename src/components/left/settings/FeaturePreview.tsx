import { useState } from '../../../lib/teact/teact';
import { getGlobal } from '../../../global';

import type { IconName } from '../../../types/icons';

import { selectCurrentUserId, selectUser } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import {
  type FeaturePageKey, getFeatureNumber, getFeatureText, getIsFeatureOn, transformOutgoingText,
} from '../../../plugins/features';

import useSelector from '../../../hooks/data/useSelector';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import MoneyAmount from '../../common/MoneyAmount';
import Wallpaper from '../../common/Wallpaper';

import styles from './FeaturePreview.module.scss';

type OwnProps = {
  page: FeaturePageKey;
};

type ListRow = { name: string; text: string; time: string; count?: number; isMuted?: boolean; color: string };

const MENU_ITEMS: [key: string, icon: IconName, title: string][] = [
  ['menuSave', 'saved-messages', 'В Избранное'], ['menuRepeat', 'reload', 'Повторить'],
  ['menuTranslate', 'language', 'Перевести'], ['menuPicture', 'media', 'Картинкой'], ['menuAi', 'ai', 'Спросить ИИ'],
  ['menuTranscribe', 'transcribe', 'Расшифровать'], ['menuCopyId', 'hashtag', 'Скопировать ID'],
  ['menuCopySender', 'user', 'ID отправителя'], ['menuSpeak', 'speaker', 'Прочитать вслух'],
  ['menuStats', 'sort-by-number', 'Слова и символы'], ['menuDetails', 'info', 'Подробности'],
];
const STANDARD_ITEMS: [key: string, icon: IconName, title: string][] = [
  ['hideMenuPin', 'pin', 'Закрепить'], ['hideMenuLink', 'link', 'Копировать ссылку'],
  ['hideMenuSelect', 'select', 'Выбрать'],
];
const MAIN_ACTIONS: [icon: IconName, title: string][] = [
  ['reply', 'Ответить'], ['copy', 'Скопировать'], ['forward', 'Переслать'], ['delete', 'Удалить'],
];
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
const SAMPLE_OUTGOING = 'спс, буду к восьми.';

const TABS: [key: string, icon: IconName, title: string][] = [
  ['hideCallsTab', 'phone-filled', 'Звонки'], ['hideNewsTab', 'news', 'Новости'], ['', 'chat-badge', 'Чаты'],
  ['', 'settings-filled', 'Настройки'],
];

// Follows the settings below it at once. Reads them on every render, as the screen redraws it after each change
const FeaturePreview = ({ page }: OwnProps) => {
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
        style={`border-radius: ${isOwn
          ? `${radius}px ${radius}px ${tail}px ${radius}px` : `${radius}px ${radius}px ${radius}px ${tail}px`}`}
      >
        {extra}
        <span className={isStreamer ? styles.blurred : undefined}>{text}</span>
        <span className={styles.meta}>
          {!isOwn && page === 'chats' && !getIsFeatureOn('hideViews') && <Icon name="eye" />}
          {!isOwn && page === 'chats' && !getIsFeatureOn('hideViews') && '1.2K '}
          {!getIsFeatureOn('hideMessageTime') && meta}
          {isOwn && <Icon name="message-read" />}
        </span>
      </div>
    );
  }

  function renderAvatar(name: string, color: string) {
    return (
      <div
        className={buildClassName(styles.avatar, isStreamer && styles.blurred)}
        style={`background: ${color}; border-radius: ${getFeatureNumber('avatarRadius', 50)}%`}
      >
        {name[0]}
      </div>
    );
  }

  function renderChat() {
    return (
      <>
        {page === 'chats' && !getIsFeatureOn('hideDates') && <div className={styles.date}>Сегодня</div>}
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
                {page === 'chats' && !getIsFeatureOn('hideRanks') && <span className={styles.rank}>админ</span>}
              </span>
            ),
          )}
        </div>
        {renderBubble('Берём, в Токио уже утро 😎', '23:26', true)}
        {page === 'chats' && !getIsFeatureOn('hideReactions') && <div className={styles.reaction}>👍 2</div>}
        {page === 'chats' && getIsFeatureOn('keepDeleted') && (
          <div className={styles.deleted}>{renderBubble('Это сообщение удалили · удалено', '23:27')}</div>
        )}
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

  function renderList() {
    const isOneLine = getFeatureText('chatLines') === 'one';
    return (
      <div className={styles.list}>
        {!getIsFeatureOn('hideFolders') && (
          <div className={styles.folders}>
            <span className={styles.folder}>Все</span>
            <span>Чаты</span>
            <span>Miroko</span>
          </div>
        )}
        {LIST_ROWS.map((row) => (
          <div key={row.name} className={styles.row}>
            <div className={styles.rowAvatar}>
              {renderAvatar(row.name, row.color)}
              {!row.isMuted && !getIsFeatureOn('hideOnlineDots') && <span className={styles.online} />}
            </div>
            <div className={buildClassName(styles.rowText, !getIsFeatureOn('hideDividers') && styles.divided)}>
              <div className={buildClassName(styles.rowName, isStreamer && styles.blurred)}>
                {row.name}
                {!row.isMuted && !getIsFeatureOn('hideVerified') && (
                  <Icon name="check-filled" className={styles.verified} />
                )}
              </div>
              {!getIsFeatureOn('hidePreview') && (
                <div className={buildClassName(styles.rowMessage, isOneLine && styles.oneLine)}>{row.text}</div>
              )}
            </div>
            <div className={styles.rowMeta}>
              <span>
                {!row.isMuted && !getIsFeatureOn('hideTicks') && <Icon name="message-read" />}
                {!getIsFeatureOn('hideChatTime') && row.time}
              </span>
              {Boolean(row.count) && !(row.isMuted && getIsFeatureOn('hideMutedBadges')) && (
                <span className={buildClassName(styles.badge, row.isMuted && styles.muted)}>{row.count}</span>
              )}
            </div>
          </div>
        ))}
        {renderTabBar()}
      </div>
    );
  }

  function renderTabBar() {
    return (
      <div className={buildClassName(styles.tabBar, styles.glass)}>
        {TABS.filter(([key]) => !key || !getIsFeatureOn(key)).map(([, icon, title]) => (
          <div key={title} className={buildClassName(styles.tab, title === 'Чаты' && styles.activeTab)}>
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
    const items = MENU_ITEMS.filter(([key]) => getIsFeatureOn(key));
    const surface = getIsFeatureOn('menuSolid') ? styles.solid : styles.glass;
    return (
      <>
        {!getIsFeatureOn('hideMenuReactions') && (
          <div className={buildClassName(styles.reactions, surface)}>👍 ❤️ 🔥 😂 👏</div>
        )}
        <div className={buildClassName(styles.message, getIsFeatureOn('menuDim') && styles.dimmed)}>
          {renderBubble('Всё в одном месте', '00:00')}
        </div>
        <div className={buildClassName(styles.menu, surface, getIsFeatureOn('bigMenu') && styles.bigMenu)}>
          {!isGrouped && MAIN_ACTIONS.slice(0, 3).map(([icon, title]) => renderMenuItem(icon, title))}
          {STANDARD_ITEMS.filter(([key]) => !getIsFeatureOn(key)).map(([, icon, title]) => renderMenuItem(icon, title))}
          {items.map(([, icon, title]) => renderMenuItem(icon, title))}
          {!isGrouped && renderMenuItem('delete', 'Удалить')}
        </div>
        {isGrouped && (
          <div className={buildClassName(styles.actions, surface)}>
            {MAIN_ACTIONS.map(([icon]) => <Icon key={icon} name={icon} />)}
          </div>
        )}
      </>
    );
  }

  function renderMenuItem(icon: IconName, title: string) {
    return (
      <div key={title} className={styles.menuItem}>
        <Icon name={icon} />
        {title}
      </div>
    );
  }

  function renderProfile() {
    const hasOwnBubble = getIsFeatureOn('ownBubbles');
    return (
      <>
        <div className={buildClassName(styles.profile, 'mg-ownProfile')}>
          <Avatar peer={currentUser} size="jumbo" className={styles.profileAvatar} />
          <div className={buildClassName(styles.profileName, 'fullName', 'mg-ownName')}>
            {[currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ')}
          </div>
          <div className={buildClassName(styles.profileStatus, 'status')}>в сети</div>
        </div>
        <div className={buildClassName(styles.bubble, styles.own, styles.sample, hasOwnBubble && 'mg-previewOwn')}>
          Так выглядят мои сообщения
        </div>
      </>
    );
  }

  function renderInput() {
    return (
      <>
        {renderBubble(transformOutgoingText(SAMPLE_OUTGOING), '18:20', true)}
        {getIsFeatureOn('smartInput') && <div className={buildClassName(styles.hint, styles.glass)}>28</div>}
        <div className={buildClassName(styles.input, styles.glass)}>
          <span className={styles.inputText}>{getIsFeatureOn('smartInput') ? '2*(5+9)=' : SAMPLE_OUTGOING}</span>
          {!getIsFeatureOn('hideEmojiButton') && <Icon name="smile" />}
        </div>
      </>
    );
  }

  function renderAi() {
    return (
      <>
        {renderBubble('See you at the station at eight', '19:02')}
        <div className={buildClassName(styles.hint, styles.glass)}>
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
    menu: renderMenu,
    send: renderInput,
    ai: renderAi,
  };

  return (
    <Wallpaper className={styles.root} isStatic>
      <div className={styles.content}>
        {(pageRenderers[page] || renderChat)()}
        {page === 'look' && renderTabBar()}
      </div>
    </Wallpaper>
  );
};

export default FeaturePreview;
