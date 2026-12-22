import type { IconName } from '../../../types/icons';

import buildClassName from '../../../util/buildClassName';
import {
  type FeaturePageKey, getFeatureNumber, getFeatureText, getIsFeatureOn, transformOutgoingText,
} from '../../../plugins/features';

import Icon from '../../common/icons/Icon';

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

const FeaturePreview = ({ page }: OwnProps) => {
  const isStreamer = getIsFeatureOn('streamer');

  function renderBubble(text: string, time: string, isOwn?: boolean, extra?: React.ReactNode) {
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
          {meta}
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
        <div className={styles.incoming}>
          {!getIsFeatureOn('hideGroupAvatars') && renderAvatar('Самир', '#ff8a5c')}
          {renderBubble('Доброе утро! Ты видел, сколько стоит билет? $10', '23:11', undefined, (
            <span className={buildClassName(styles.name, isStreamer && styles.blurred)}>Самир</span>
          ))}
        </div>
        {renderBubble('В Токио уже утро 😎', '23:26', true)}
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
            {renderAvatar(row.name, row.color)}
            <div className={styles.rowText}>
              <div className={isStreamer ? styles.blurred : styles.rowName}>{row.name}</div>
              {!getIsFeatureOn('hidePreview') && (
                <div className={buildClassName(styles.rowMessage, isOneLine && styles.oneLine)}>{row.text}</div>
              )}
            </div>
            <div className={styles.rowMeta}>
              {row.time}
              {Boolean(row.count) && !(row.isMuted && getIsFeatureOn('hideMutedBadges')) && (
                <span className={buildClassName(styles.badge, row.isMuted && styles.muted)}>{row.count}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    );
  }

  function renderMenu() {
    const isGrouped = getIsFeatureOn('menuGroup');
    const items = MENU_ITEMS.filter(([key]) => getIsFeatureOn(key));
    const surface = getIsFeatureOn('menuSolid') ? styles.solid : styles.glass;
    return (
      <>
        <div className={getIsFeatureOn('menuDim') ? styles.dimmed : undefined}>
          {renderBubble('Всё в одном месте', '00:00')}
        </div>
        <div className={buildClassName(styles.menu, surface)}>
          {!isGrouped && MAIN_ACTIONS.slice(0, 3).map(([icon, title]) => renderMenuItem(icon, title))}
          {items.map(([, icon, title]) => renderMenuItem(icon, title))}
          {!isGrouped && renderMenuItem('delete', 'Удалить')}
          {isGrouped && !items.length && renderMenuItem('select', 'Выбрать')}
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

  function renderInput() {
    return (
      <>
        {renderBubble(transformOutgoingText(SAMPLE_OUTGOING), '18:20', true)}
        {getIsFeatureOn('smartInput') && <div className={buildClassName(styles.hint, styles.glass)}>28</div>}
        <div className={buildClassName(styles.input, styles.glass)}>
          {getIsFeatureOn('smartInput') ? '2*(5+9)=' : SAMPLE_OUTGOING}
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

  return (
    <div className={styles.root} aria-hidden>
      {page === 'fonts' ? renderFonts() : page === 'list' ? renderList() : page === 'menu' ? renderMenu()
        : page === 'send' ? renderInput() : page === 'ai' ? renderAi() : renderChat()}
    </div>
  );
};

export default FeaturePreview;
