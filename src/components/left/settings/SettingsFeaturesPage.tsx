import { memo, useEffect } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { SettingsScreens } from '../../../types';

import { selectMessageTextSize } from '../../../global/selectors/sharedState';
import { applyMessageTextSize } from '../../../util/messageTextSize';
import { clearDeletedMessages, loadDeletedMessages } from '../../../plugins/deletedMessages';
import { getFeaturePageKey } from '../../../plugins/featurePage';
import { FEATURE_SECTIONS, getIsFeatureOn, subscribeToFeatures } from '../../../plugins/features';
import { showPluginDialog } from '../../../plugins/pluginHost';

import useSelector from '../../../hooks/data/useSelector';
import useDerivedState from '../../../hooks/useDerivedState';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import Slider from '../../gili/primitives/Slider';
import SliderField from '../../gili/templates/SliderField';
import ChatThemesPicker from './ChatThemesPicker';
import FeatureField from './FeatureField';
import FeaturePreview from './FeaturePreview';

import styles from './SettingsFeatures.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

const MIN_TEXT_SIZE = 12;
const MAX_TEXT_SIZE = 24;

const SettingsFeaturesPage = ({ isActive, onReset }: OwnProps) => {
  const { openSettingsScreen } = getActions();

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

  return (
    <div className="settings-content custom-scroll">
      <div className={styles.stickyPreview}><FeaturePreview page={pageKey} /></div>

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
          <Island key={title}>{features.map((feature) => <FeatureField key={feature.key} feature={feature} />)}</Island>
        </>
      ))}

      {pageKey === 'chats' && getIsFeatureOn('keepDeleted') && (
        <Island>
          <Row title="Удалённые сообщения" dividerInset={RowDividerInset.Edge} onClick={handleShowDeleted} />
        </Island>
      )}
    </div>
  );
};

export default memo(SettingsFeaturesPage);
