import type { ChangeEvent } from 'react';
import { memo, useEffect } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { SettingsScreens } from '../../../types';

import { selectPerformanceSettings } from '../../../global/selectors';
import { selectMessageTextSize } from '../../../global/selectors/sharedState';
import { applyMessageTextSize } from '../../../util/messageTextSize';
import { clearDeletedMessages, loadDeletedMessages } from '../../../plugins/deletedMessages';
import { getFeaturePageKey } from '../../../plugins/featurePage';
import { FEATURE_SECTIONS, getIsFeatureOn, subscribeToFeatures } from '../../../plugins/features';
import { showPluginDialog } from '../../../plugins/pluginHost';
import { addOwnPicture, getHasOwnPicture } from '../../../plugins/profileLook';

import useSelector from '../../../hooks/data/useSelector';
import useDerivedState from '../../../hooks/useDerivedState';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandTitle } from '../../gili/layout/Island';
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

const SettingsFeaturesPage = ({ isActive, onReset }: OwnProps) => {
  const { openSettingsScreen, showNotification, updatePerformanceSettings } = getActions();

  const lang = useLang();
  const performance = useSelector(selectPerformanceSettings);

  const forceUpdate = useForceUpdate();
  const pageKey = useDerivedState(getFeaturePageKey);
  const textSize = useSelector(selectMessageTextSize);

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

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

  const handlePictureChange = useLastCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    try {
      await addOwnPicture(file);
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    input.value = '';
  });

  return (
    <div className={styles.page}>
      <FeaturePreview page={pageKey} />
      <div className="settings-content custom-scroll" key={pageKey}>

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

        {FEATURE_SECTIONS.filter((section) => section.page === pageKey).map(({ title, features }) => (
          <>
            <IslandTitle>{title}</IslandTitle>
            <Island key={title}>
              {features.map((feature) => <FeatureField key={feature.key} feature={feature} />)}
            </Island>
          </>
        ))}

        {pageKey === 'profile' && (
          <Island>
            <div className={styles.fileRow}>
              <Row
                before={<RowIcon name="media" color="blue" />}
                title={getHasOwnPicture() ? 'Заменить картинку фона' : 'Выбрать картинку для фона'}
                dividerInset={RowDividerInset.IconCompact}
              />
              <input
                type="file"
                accept="image/*"
                className={styles.file}
                aria-label="Выбрать картинку для фона"
                onChange={handlePictureChange}
              />
            </div>
          </Island>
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

        {pageKey === 'chats' && getIsFeatureOn('keepDeleted') && (
          <Island>
            <Row title="Удалённые сообщения" dividerInset={RowDividerInset.Edge} onClick={handleShowDeleted} />
          </Island>
        )}
      </div>
    </div>
  );
};

export default memo(SettingsFeaturesPage);
