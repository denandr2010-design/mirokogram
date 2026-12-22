import type { ChangeEvent } from 'react';
import { memo, useEffect, useRef, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { SettingsScreens } from '../../../types';

import { selectPerformanceSettings } from '../../../global/selectors';
import { selectMessageTextSize } from '../../../global/selectors/sharedState';
import { applyMessageTextSize } from '../../../util/messageTextSize';
import { clearDeletedMessages, loadDeletedMessages } from '../../../plugins/deletedMessages';
import { getFeaturePageKey } from '../../../plugins/featurePage';
import {
  FEATURE_SECTIONS, getFeatureText, getIsFeatureOn, setFeature, subscribeToFeatures,
} from '../../../plugins/features';
import {
  cleanStore, createStore, getShareState, shareOwnLook, subscribeToLooks, unshareOwnLook,
} from '../../../plugins/looks/sharedLooks';
import { askInDialog, showPluginDialog } from '../../../plugins/pluginHost';
import { addOwnMedia, getHasOwnMedia, type OwnMediaKind } from '../../../plugins/profileLook';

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
import ChatThemesPicker from './ChatThemesPicker';
import FeatureField from './FeatureField';
import FeaturePreview from './FeaturePreview';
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
  },
  {
    kind: 'frame',
    featureKey: 'avatarRing',
    icon: 'user',
    title: 'Добавить свою рамку',
    newTitle: 'Заменить свою рамку',
  },
  {
    kind: 'decor',
    featureKey: 'avatarDecor',
    icon: 'star',
    title: 'Добавить своё украшение',
    newTitle: 'Заменить своё украшение',
  },
] as const;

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
    const question = 'Оформление уйдёт сообщением от твоего имени в открытую группу Mirokogram: баннер, рамка и вид '
      + 'имени. Её может открыть кто угодно, и там видно, что ты пользуешься Mirokogram. Убрать можно в любой момент.';
    if (!share.isPublished && !await askInDialog(question, 'Показать всем')) return;
    await runShare(shareOwnLook, 'Готово. Другие увидят это в течение 10 минут');
  });

  const handleUnshare = useLastCallback(() => runShare(unshareOwnLook, 'Оформление убрано'));

  const handleCreateStore = useLastCallback(async () => {
    const question = 'На твоём аккаунте появится открытая группа «Mirokogram Looks» с именем @mirokogram_looks. '
      + 'Не удаляй её: в ней хранится оформление всех пользователей, а её создатель получает особую галочку.';
    if (!await askInDialog(question, 'Создать')) return;
    await runShare(createStore, 'Группа создана. Теперь нажми «Показать всем»');
  });

  const handleResetDecor = useLastCallback(() => {
    setFeature('decorSize', 100);
    ['decorX', 'decorY', 'decorAngle'].forEach((key) => setFeature(key, 0));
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

  const handlePictureChange = useLastCallback(async (e: ChangeEvent<HTMLInputElement>, kind: OwnMediaKind) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await addOwnMedia(kind, file);
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    input.value = '';
  });

  return (
    <div className={styles.page}>
      <FeaturePreview page={pageKey} onSelect={handleSelect} />
      <div ref={contentRef} className="settings-content custom-scroll" key={pageKey}>
        {pageKey !== 'motion' && (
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
            </Island>
            <IslandTitle>Тема</IslandTitle>
            <Island><ChatThemesPicker /></Island>
          </>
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
          <>
            <Island>
              {OWN_MEDIA.map(({ kind, featureKey, icon, title, newTitle }) => (
                <div key={kind} className={styles.fileRow}>
                  <Row
                    before={<RowIcon name={icon} color="blue" />}
                    title={getHasOwnMedia(featureKey) ? newTitle : title}
                    dividerInset={RowDividerInset.IconCompact}
                  />
                  <input
                    type="file"
                    accept={kind === 'decor' ? 'image/*' : 'image/*,video/*'}
                    className={styles.file}
                    aria-label={title}
                    onChange={(e) => handlePictureChange(e, kind)}
                  />
                </div>
              ))}
            </Island>
            <IslandDescription>
              Для баннера и рамки подойдут фото, гифка или видео. Рамка с прозрачной серединой ложится поверх
              аватарки. Для украшения бери PNG или гифку без фона, место и размер настраиваются ниже.
            </IslandDescription>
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
            </Island>
            <IslandDescription>
              {share.canCreateStore
                ? 'В ней хранится оформление всех, кто им делится. Создать её нужно один раз, это делаешь только ты.'
                : 'Твой баннер, рамку и имя увидят те, кто открыл Telegram через Mirokogram.'}
            </IslandDescription>
            {share.isOwner && (
              <>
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

        {FEATURE_SECTIONS.filter((section) => section.page === pageKey).map(({ title, features }) => (
          <>
            <IslandTitle>{title}</IslandTitle>
            <Island key={title}>
              {features.filter(({ dependsOn }) => !dependsOn || getFeatureText(dependsOn)).map((feature) => (
                <div key={feature.key} className={styles.featureRow} data-feature-row={feature.key}>
                  <FeatureField feature={feature} />
                </div>
              ))}
              {features.some(({ key }) => key === 'avatarDecor') && getFeatureText('avatarDecor') && (
                <Row
                  title="Сбросить подгонку украшения"
                  dividerInset={RowDividerInset.Edge}
                  onClick={handleResetDecor}
                />
              )}
            </Island>
          </>
        ))}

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

        {pageKey === 'chats' && getIsFeatureOn('keepDeleted') && (
          <Island>
            <Row title="Удалённые сообщения" dividerInset={RowDividerInset.Edge} onClick={handleShowDeleted} />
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
