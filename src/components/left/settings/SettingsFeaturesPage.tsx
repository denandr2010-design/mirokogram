import type { ChangeEvent } from 'react';
import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';
import { getActions, getGlobal } from '../../../global';

import type { AvatarPlace } from '../../../plugins/looks/look';
import { SettingsScreens } from '../../../types';

import { selectPerformanceSettings } from '../../../global/selectors';
import { selectMessageTextSize } from '../../../global/selectors/sharedState';
import { applyMessageTextSize } from '../../../util/messageTextSize';
import { clearDeletedMessages, loadDeletedMessages } from '../../../plugins/deletedMessages';
import { getFeaturePageKey } from '../../../plugins/featurePage';
import {
  FEATURE_SECTIONS, getIsFeatureOn, type ProfileTab, setFeature, subscribeToFeatures,
} from '../../../plugins/features';
import { showInAppBanner } from '../../../plugins/inAppBanners';
import {
  cleanStore, createStore, getShareState, getTesterIds, shareMark, shareOwnLook, subscribeToLooks, unshareOwnLook,
} from '../../../plugins/looks/sharedLooks';
import { askForTester, getTesterName, toggleTester } from '../../../plugins/looks/testers';
import { askInDialog, showPluginDialog } from '../../../plugins/pluginHost';
import { addOwnMedia, type FeatureMediaKind, getHasOwnMedia } from '../../../plugins/profileLook';

import useSelector from '../../../hooks/data/useSelector';
import useDerivedState from '../../../hooks/useDerivedState';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Slider from '../../gili/primitives/Slider';
import SliderField from '../../gili/templates/SliderField';
import SwitchField from '../../gili/templates/SwitchField';
import AndroidAppSettings from './AndroidAppSettings';
import AvatarPlaceEditor from './AvatarPlaceEditor';
import BlocksEditor from './BlocksEditor';
import ChatThemesPicker from './ChatThemesPicker';
import DecorEditor from './DecorEditor';
import FeatureField from './FeatureField';
import FeaturePreview from './FeaturePreview';
import HidingEditor from './HidingEditor';
import LiveWallpaperRows from './LiveWallpaperRows';
import Segments from './Segments';
import { PERFORMANCE_OPTIONS } from './SettingsPerformance';

import styles from './SettingsFeatures.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

const MIN_TEXT_SIZE = 12;
const MAX_TEXT_SIZE = 24;
const HIGHLIGHT_DELAY = 250;
const HIGHLIGHT_DURATION = 1400;

const OWN_MEDIA = [
  {
    kind: 'banner',
    featureKey: 'profileBanner',
    icon: 'media',
    title: 'Добавить свой баннер',
    newTitle: 'Заменить свой баннер',
    tab: 'back',
  },
  {
    kind: 'row',
    featureKey: 'rowBanner',
    icon: 'comments',
    title: 'Добавить фон для списка чатов',
    newTitle: 'Заменить фон для списка чатов',
    tab: 'back',
  },
  {
    kind: 'page',
    featureKey: 'pageBack',
    icon: 'media',
    title: 'Добавить свой фон страницы',
    newTitle: 'Заменить свой фон страницы',
    tab: 'back',
  },
  {
    kind: 'frame',
    featureKey: 'avatarRing',
    icon: 'user',
    title: 'Добавить свою рамку',
    newTitle: 'Заменить свою рамку',
    tab: 'avatar',
  },
] as const;

const PROFILE_TABS: [value: ProfileTab, label: string][] = [
  ['back', 'Фон'], ['avatar', 'Аватарка'], ['name', 'Имя'], ['blocks', 'Блоки'], ['share', 'Показ'],
];
const AVATAR_PLACES: [value: AvatarPlace, label: string][] = [
  ['profile', 'В профиле'], ['list', 'В списке'], ['chat', 'В чатах'],
];
const TAB_RENDER_DELAY = 100;

const SettingsFeaturesPage = ({ isActive, onReset }: OwnProps) => {
  const { openSettingsScreen, showNotification, updatePerformanceSettings } = getActions();

  const contentRef = useRef<HTMLDivElement>();

  const lang = useLang();
  const performance = useSelector(selectPerformanceSettings);

  const forceUpdate = useForceUpdate();
  const pageKey = useDerivedState(getFeaturePageKey);
  const textSize = useSelector(selectMessageTextSize);

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  const [profileTab, setProfileTab] = useState<ProfileTab>('back');
  const [avatarPlace, setAvatarPlace] = useState<AvatarPlace>('profile');
  const [isSharing, setIsSharing] = useState(false);
  const share = getShareState();
  useEffect(() => subscribeToLooks(forceUpdate), [forceUpdate]);
  useEffect(() => subscribeToFeatures(forceUpdate), [forceUpdate]);

  const handleShowDeleted = useLastCallback(async () => {
    const messages = await loadDeletedMessages();
    const text = messages.map(({
      chat, sender, date, text: messageText,
    }) => {
      const title = chat && chat !== sender ? `${sender}, ${chat}` : sender;
      return `${title}, ${new Date(date * 1000).toLocaleString()}\n${messageText}`;
    }).join('\n\n');
    const { button } = await showPluginDialog({
      title: 'Удалённые сообщения',
      message: text || 'Пока пусто',
      positive: 'Закрыть',
      neutral: messages.length ? 'Очистить' : undefined,
    });
    if (button === -3) await clearDeletedMessages();
  });

  const handleSelect = useLastCallback((key: string) => {
    const tab = FEATURE_SECTIONS.find(({ features }) => features.some((feature) => feature.key === key))?.tab;
    if (!tab || tab === profileTab) {
      highlight(key);
      return;
    }
    setProfileTab(tab);
    window.setTimeout(() => highlight(key), TAB_RENDER_DELAY);
  });

  const highlight = useLastCallback((key: string) => {
    const row = contentRef.current?.querySelector<HTMLElement>(`[data-feature-row="${key}"]`);
    if (!row) return;
    // `scrollIntoView` would move the page itself along with the list
    const list = contentRef.current!;
    const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollBy({ top: offset - (list.clientHeight - row.offsetHeight) / 2, behavior: 'smooth' });
    row.animate([
      { backgroundColor: 'transparent' },
      { backgroundColor: 'color-mix(in srgb, var(--color-primary) 32%, transparent)', offset: 0.3 },
      { backgroundColor: 'transparent' },
    ], { duration: HIGHLIGHT_DURATION, delay: HIGHLIGHT_DELAY });
  });

  const handleShowBanner = useLastCallback(() => {
    showInAppBanner({
      key: String(Date.now()),
      title: 'Mirokogram',
      topicTitle: 'Тема',
      body: 'Так выглядит новое сообщение, пока приложение открыто. Смахни вверх, чтобы убрать',
      chatId: getGlobal().currentUserId,
    });
  });

  const runShare = async (action: () => Promise<void>, doneText: string | (() => string)) => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      await action();
      showNotification({ message: typeof doneText === 'string' ? doneText : doneText() });
    } catch (err) {
      showNotification({ message: getShareError(err) });
    } finally {
      setIsSharing(false);
    }
  };

  const handleShare = useLastCallback(async () => {
    const question = 'Оформление уйдёт сообщением от твоего имени в открытую группу Mirokogram: баннер, фон, '
      + 'украшения, имя и блоки. Её может открыть кто угодно, и там видно, что ты пользуешься Mirokogram. '
      + 'Убрать можно в любой момент.';
    if (!share.isPublished && !await askInDialog(question, 'Показать всем')) return;
    await runShare(shareOwnLook, 'Готово. Другие увидят это в течение 10 минут');
  });

  const handleUnshare = useLastCallback(() => runShare(shareMark, 'Оформление убрано, галка осталась'));

  const handleMarkToggle = useLastCallback(async () => {
    if (share.isMarked) {
      const question = share.isPublished ? 'Вместе с галкой другие перестанут видеть и твоё оформление.'
        : 'Другие больше не увидят, что ты пользуешься Mirokogram.';
      if (await askInDialog(question, 'Убрать')) await runShare(unshareOwnLook, 'Галка убрана');
      return;
    }
    const question = 'Для этого от твоего имени уйдёт короткое сообщение в открытую группу @mirokogram_looks. Её может '
      + 'открыть кто угодно, и там видно, что ты пользуешься Mirokogram.';
    if (await askInDialog(question, 'Показать галку')) {
      await runShare(shareMark, 'Готово. Другие увидят галку в течение 10 минут');
    }
  });

  const handleCreateStore = useLastCallback(async () => {
    const question = 'На твоём аккаунте появится открытая группа «Mirokogram Looks» с именем @mirokogram_looks. '
      + 'Не удаляй её: в ней хранится оформление всех пользователей, а её создатель получает особую галочку.';
    if (!await askInDialog(question, 'Создать')) return;
    await runShare(createStore, 'Группа создана. Теперь нажми «Показать всем»');
  });

  const handleCleanStore = useLastCallback(async () => {
    const question = 'Из группы Mirokogram Looks удалятся чужая переписка, записи о входе и устаревшие оформления. '
      + 'Твои сообщения и действующие оформления останутся.';
    if (!await askInDialog(question, 'Очистить')) return;
    let count = 0;
    await runShare(async () => {
      count = await cleanStore(true);
    }, () => (count ? `Удалено сообщений: ${count}` : 'Мусора нет'));
  });

  const handlePictureChange = useLastCallback(async (e: ChangeEvent<HTMLInputElement>, kind: FeatureMediaKind) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await addOwnMedia(kind, file, avatarPlace);
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    input.value = '';
  });

  const isAndroid = pageKey === 'android';

  return (
    <div className={styles.page}>
      {!isAndroid && <FeaturePreview page={pageKey} tab={profileTab} onSelect={handleSelect} />}
      <div ref={contentRef} className="settings-content custom-scroll" key={pageKey}>
        {isAndroid && <AndroidAppSettings />}
        {pageKey !== 'motion' && !isAndroid && (
          <div className={styles.previewHint}>Нажми на что-нибудь в окне, покажу его настройку</div>
        )}

        {pageKey === 'look' && (
          <>
            <Island>
              <SliderField label="Размер текста" value={String(textSize)}>
                <Slider min={MIN_TEXT_SIZE} max={MAX_TEXT_SIZE} value={textSize} onChange={applyMessageTextSize} />
              </SliderField>
              <Row
                before={<RowIcon name="media" color="blue" />}
                title="Фон чата"
                dividerInset={RowDividerInset.IconCompact}
                onClick={() => openSettingsScreen({ screen: SettingsScreens.GeneralChatBackground })}
              />
              <LiveWallpaperRows />
            </Island>
            <IslandTitle>Тема</IslandTitle>
            <Island><ChatThemesPicker /></Island>
          </>
        )}

        {pageKey === 'banners' && (
          <Island>
            <Row
              before={<RowIcon name="eye" color="green" />}
              title="Показать пример"
              dividerInset={RowDividerInset.IconCompact}
              onClick={handleShowBanner}
            />
          </Island>
        )}

        {pageKey === 'folders' && (
          <Island>
            <Row
              before={<RowIcon name="folder-filled" color="blue" />}
              title="Создать и изменить папки"
              subtitle="Чаты в папке, порядок, ссылка, удаление"
              dividerInset={RowDividerInset.IconCompact}
              onClick={() => openSettingsScreen({ screen: SettingsScreens.Folders })}
            />
          </Island>
        )}

        {pageKey === 'profile' && (
          <Segments
            options={PROFILE_TABS}
            value={profileTab}
            className={styles.tabs}
            onChange={setProfileTab}
          />
        )}

        {pageKey === 'profile' && (profileTab === 'back' || profileTab === 'avatar') && (
          <>
            {profileTab === 'avatar' && (
              <Segments options={AVATAR_PLACES} value={avatarPlace} onChange={setAvatarPlace} />
            )}
            <Island>
              {OWN_MEDIA.filter(({ tab }) => tab === profileTab).map(({ kind, featureKey, icon, title, newTitle }) => (
                <div key={kind} className={styles.fileRow}>
                  <Row
                    before={<RowIcon name={icon} color="blue" />}
                    title={getHasOwnMedia(featureKey) ? newTitle : title}
                    dividerInset={RowDividerInset.IconCompact}
                  />
                  <input
                    type="file"
                    accept="image/*,video/*"
                    className={styles.file}
                    aria-label={title}
                    onChange={(e) => handlePictureChange(e, kind)}
                  />
                </div>
              ))}
            </Island>
            <IslandDescription>
              Подойдут фото, гифка или видео.
              {' '}
              {profileTab === 'back' ? 'В списке чатов видео не движется, а гифка движется.'
                : 'Рамка с прозрачной серединой ложится поверх аватарки.'}
            </IslandDescription>
          </>
        )}

        {pageKey === 'profile' && profileTab === 'blocks' && <BlocksEditor />}
        {pageKey === 'profile' && profileTab === 'avatar' && avatarPlace !== 'profile' && (
          <AvatarPlaceEditor place={avatarPlace} />
        )}

        {pageKey === 'profile' && profileTab === 'share' && (
          <>
            <Island>
              {share.canCreateStore ? (
                <Row
                  before={<RowIcon name="group" color="purple" />}
                  title="Создать общую группу"
                  dividerInset={RowDividerInset.IconCompact}
                  onClick={handleCreateStore}
                />
              ) : (
                <Row
                  before={<RowIcon name="eye" color="green" />}
                  title={isSharing ? 'Отправляю…' : share.isPublished ? 'Обновить у всех' : 'Показать всем'}
                  dividerInset={RowDividerInset.IconCompact}
                  onClick={handleShare}
                />
              )}
              {share.isPublished && (
                <Row
                  before={<RowIcon name="eye-crossed" color="red" />}
                  title="Убрать у всех"
                  dividerInset={RowDividerInset.IconCompact}
                  onClick={handleUnshare}
                />
              )}
              {!share.canCreateStore && !share.isOwner && (
                <SwitchField
                  label="Галка у моего имени"
                  description="Её видят другие в Mirokogram"
                  checked={share.isMarked}
                  onChange={handleMarkToggle}
                />
              )}
            </Island>
            <IslandDescription>
              {share.canCreateStore
                ? 'В ней хранится оформление всех, кто им делится. Создать её нужно один раз, это делаешь только ты.'
                : 'Твой профиль со всем оформлением увидят те, кто открыл Telegram через Mirokogram.'}
            </IslandDescription>
            {share.isOwner && (
              <>
                <IslandTitle>Тестеры</IslandTitle>
                <Island>
                  {getTesterIds().map((userId) => (
                    <Row
                      key={userId}
                      before={<RowIcon name="user" color="green" />}
                      title={getTesterName(userId)}
                      subtitle="Нажми, чтобы забрать значок"
                      dividerInset={RowDividerInset.IconCompact}
                      onClick={() => void toggleTester(userId)}
                    />
                  ))}
                  <Row
                    before={<RowIcon name="add-user" color="blue" />}
                    title="Добавить тестера"
                    dividerInset={RowDividerInset.IconCompact}
                    onClick={askForTester}
                  />
                </Island>
                <IslandDescription>
                  Ещё значок можно выдать в чате с человеком: меню «⋯» вверху, «Сделать тестером».
                </IslandDescription>
                <IslandTitle>Защита общей группы</IslandTitle>
                <Island>
                  <SwitchField
                    label="Автозащита"
                    description="Удаляет мусор, а за спам блокирует на сутки"
                    checked={getIsFeatureOn('looksGuard')}
                    onChange={(isOn) => setFeature('looksGuard', isOn)}
                  />
                  <Row
                    before={<RowIcon name="delete" color="red" />}
                    title="Очистить группу сейчас"
                    dividerInset={RowDividerInset.IconCompact}
                    onClick={handleCleanStore}
                  />
                </Island>
                <IslandDescription>
                  Работает, пока у тебя открыт Mirokogram. Чтобы убрать чужое оформление или заблокировать человека,
                  нажми на его значок в профиле.
                </IslandDescription>
              </>
            )}
          </>
        )}

        {FEATURE_SECTIONS.filter(({ page, tab }) => (
          page === pageKey && (!tab || tab === profileTab) && !(tab === 'avatar' && avatarPlace !== 'profile')
        )).map(({ title, features }) => (
          <>
            <IslandTitle>{title}</IslandTitle>
            <Island key={title}>
              {features.map((feature) => (
                <div key={feature.key} className={styles.featureRow} data-feature-row={feature.key}>
                  <FeatureField feature={feature} />
                </div>
              ))}
            </Island>
          </>
        ))}

        {pageKey === 'profile' && profileTab === 'avatar' && avatarPlace === 'profile' && (
          <DecorEditor key="profile" place="profile" />
        )}

        {pageKey === 'motion' && PERFORMANCE_OPTIONS.map(([section, options]) => (
          <>
            <IslandTitle>{lang(section)}</IslandTitle>
            <Island key={section}>
              {options.map(({ key, label, disabled }) => (
                <SwitchField
                  key={key}
                  label={lang(label)}
                  checked={performance[key]}
                  disabled={disabled}
                  onChange={(isOn) => updatePerformanceSettings({ [key]: isOn })}
                />
              ))}
            </Island>
          </>
        ))}

        {pageKey === 'messages' && <HidingEditor />}
        {pageKey === 'messages' && getIsFeatureOn('keepDeleted') && (
          <Island>
            <Row
              before={<RowIcon name="eye-crossed" color="gray" />}
              title="Все удалённые сообщения"
              dividerInset={RowDividerInset.IconCompact}
              onClick={handleShowDeleted}
            />
          </Island>
        )}
      </div>
    </div>
  );
};

function getShareError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  if (message.includes('FLOOD')) return 'Telegram просит подождать. Попробуй через несколько минут.';
  if (/CHANNEL_PRIVATE|BANNED|KICKED/.test(message)) return 'Тебе закрыли публикацию оформления';
  return message;
}

export default memo(SettingsFeaturesPage);
