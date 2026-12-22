import type { ChangeEvent } from 'react';
import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { copyTextToClipboard } from '../../../util/clipboard';
import { createAdminFolder } from '../../../plugins/adminFolder';
import { openAiChat } from '../../../plugins/aiChat';
import { openFeaturePage } from '../../../plugins/featurePage';
import {
  exportFeatures, FEATURE_PAGES, FEATURE_SECTIONS, importFeatures, resetFeatures, subscribeToFeatures,
} from '../../../plugins/features';
import { askInDialog, showPluginDialog } from '../../../plugins/pluginHost';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import InputText from '../../ui/InputText';
import FeatureField from './FeatureField';
import FeaturePreview from './FeaturePreview';

import styles from './SettingsFeatures.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

const SettingsFeatures = ({ isActive, onReset }: OwnProps) => {
  const { showNotification } = getActions();

  const forceUpdate = useForceUpdate();
  const [query, setQuery] = useState('');

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  useEffect(() => subscribeToFeatures(forceUpdate), [forceUpdate]);

  const handleExport = useLastCallback(() => {
    copyTextToClipboard(exportFeatures());
    showNotification({ message: 'Настройки функций скопированы' });
  });

  const handleImport = useLastCallback(async () => {
    const { button, values } = await showPluginDialog({
      title: 'Загрузить настройки',
      fields: [{ kind: 'input', id: 0, hint: 'Вставь скопированные настройки функций' }],
      positive: 'Загрузить',
      negative: 'Отмена',
    });
    const json = String(values?.[0] || '').trim();
    if (button !== -1 || !json) return;
    try {
      importFeatures(json);
      showNotification({ message: 'Настройки функций загружены' });
    } catch {
      showNotification({ message: 'Это не похоже на настройки функций' });
    }
  });

  const handleReset = useLastCallback(async () => {
    if (await askInDialog('Выключить все функции и сбросить их настройки?', 'Сбросить')) resetFeatures();
  });

  const lowerQuery = query.trim().toLowerCase();
  const foundFeatures = lowerQuery ? FEATURE_SECTIONS.flatMap(({ features }) => features)
    .filter(({ title, description }) => `${title} ${description || ''}`.toLowerCase().includes(lowerQuery)) : undefined;

  return (
    <div className="settings-content custom-scroll">
      <FeaturePreview page="look" />
      <Island>
        <div className={styles.field}>
          <InputText
            label="Найти функцию"
            value={query}
            noMargin
            onChange={(e: ChangeEvent<HTMLInputElement>) => setQuery(e.currentTarget.value)}
          />
        </div>
      </Island>

      {foundFeatures ? (
        foundFeatures.length ? (
          <Island>{foundFeatures.map((feature) => <FeatureField key={feature.key} feature={feature} />)}</Island>
        ) : <IslandDescription>Такой функции пока нет</IslandDescription>
      ) : (
        <>
          <Island>
            {FEATURE_PAGES.map(({
              key, title, subtitle, icon, color,
            }) => (
              <Row
                key={key}
                before={<RowIcon name={icon} color={color} />}
                title={title}
                subtitle={subtitle}
                dividerInset={RowDividerInset.IconCompact}
                onClick={() => openFeaturePage(key)}
              />
            ))}
          </Island>

          <IslandTitle>Инструменты</IslandTitle>
          <Island>
            <Row
              title="ИИ-чат"
              subtitle="Вопросы нейросети по твоему ключу"
              dividerInset={RowDividerInset.Edge}
              onClick={() => openAiChat()}
            />
            <Row
              title="Создать папку «Админ»"
              subtitle="Группы и каналы, где ты владелец или админ"
              dividerInset={RowDividerInset.Edge}
              onClick={createAdminFolder}
            />
          </Island>

          <IslandTitle>Настройки функций</IslandTitle>
          <Island>
            <Row
              title="Скопировать"
              subtitle="Чтобы перенести или поделиться. Ключ ИИ не копируется"
              dividerInset={RowDividerInset.Edge}
              onClick={handleExport}
            />
            <Row title="Загрузить" dividerInset={RowDividerInset.Edge} onClick={handleImport} />
            <Row title="Сбросить всё" dividerInset={RowDividerInset.Edge} onClick={handleReset} />
          </Island>
          <IslandDescription>
            Функции работают только на этом устройстве. Часть изменений в открытом чате видна после повторного входа.
          </IslandDescription>
        </>
      )}
    </div>
  );
};

export default memo(SettingsFeatures);
