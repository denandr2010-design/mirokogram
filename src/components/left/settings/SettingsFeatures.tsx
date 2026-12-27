import type { ChangeEvent } from 'react';
import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { SettingsScreens } from '../../../types';

import { copyTextToClipboard } from '../../../util/clipboard';
import { createAdminFolder } from '../../../plugins/adminFolder';
import { openAiChat } from '../../../plugins/aiChat';
import { CAN_GET_ANDROID_APP, downloadAndroidApp } from '../../../plugins/androidOffer';
import { openFeaturePage } from '../../../plugins/featurePage';
import {
  exportFeatures, FEATURE_PAGES, FEATURE_SECTIONS, type FeaturePageGroup, importFeatures, resetFeatures,
  subscribeToFeatures,
} from '../../../plugins/features';
import { askInDialog, getPlugins, showPluginDialog } from '../../../plugins/pluginHost';
import { buildSpeedReport } from '../../../plugins/speedReport';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import InputText from '../../ui/InputText';
import FeatureField from './FeatureField';

import styles from './SettingsFeatures.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

const PAGE_GROUPS: [group: FeaturePageGroup, title: string][] = [
  ['design', 'Внешний вид'], ['chatting', 'Общение'], ['system', 'Приложение'],
];

const SettingsFeatures = ({ isActive, onReset }: OwnProps) => {
  const { showNotification, openSettingsScreen } = getActions();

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

  const handleSpeedReport = useLastCallback(async () => {
    const report = buildSpeedReport();
    const { button } = await showPluginDialog({
      title: 'Отчёт о скорости', message: report, positive: 'Скопировать', negative: 'Закрыть',
    });
    if (button !== -1) return;
    copyTextToClipboard(report);
    showNotification({ message: 'Отчёт скопирован' });
  });

  const handleGetApp = useLastCallback(async () => {
    if (!await downloadAndroidApp()) showNotification({ message: 'Не вышло скачать. Попробуй позже' });
  });

  const handleReset = useLastCallback(async () => {
    if (await askInDialog('Выключить все функции и сбросить их настройки?', 'Сбросить')) resetFeatures();
  });

  const pluginCount = getPlugins().filter(({ isEnabled }) => isEnabled).length;
  const lowerQuery = query.trim().toLowerCase();
  const foundFeatures = lowerQuery ? FEATURE_SECTIONS.flatMap(({ features }) => features)
    .filter(({ title, description }) => `${title} ${description || ''}`.toLowerCase().includes(lowerQuery)) : undefined;

  return (
    <div className="settings-content custom-scroll">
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
          {PAGE_GROUPS.map(([group, groupTitle]) => (
            <>
              <IslandTitle>{groupTitle}</IslandTitle>
              <Island key={group}>
                {FEATURE_PAGES.filter((page) => page.group === group).map(({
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
                {group === 'system' && CAN_GET_ANDROID_APP && (
                  <Row
                    before={<RowIcon name="device-android" color="green" />}
                    title="Приложение для Android"
                    subtitle="Скачать APK: уведомления в фоне, плеер на экране блокировки"
                    dividerInset={RowDividerInset.IconCompact}
                    onClick={handleGetApp}
                  />
                )}
                {group === 'system' && (
                  <Row
                    before={<RowIcon name="bot-commands-filled" color="orange" />}
                    title="Плагины"
                    subtitle="Свои команды, плагины exteraGram"
                    after={pluginCount || undefined}
                    dividerInset={RowDividerInset.IconCompact}
                    testId="settings-plugins"
                    onClick={() => openSettingsScreen({ screen: SettingsScreens.Plugins })}
                  />
                )}
              </Island>
            </>
          ))}

          <IslandTitle>Инструменты</IslandTitle>
          <Island>
            <Row
              before={<RowIcon name="ai" color="purple" />}
              title="ИИ-чат"
              subtitle="Вопросы нейросети по твоему ключу"
              dividerInset={RowDividerInset.IconCompact}
              onClick={() => openAiChat()}
            />
            <Row
              before={<RowIcon name="folder-filled" color="blue" />}
              title="Создать папку «Админ»"
              subtitle="Группы и каналы, где ты владелец или админ"
              dividerInset={RowDividerInset.IconCompact}
              onClick={createAdminFolder}
            />
            <Row
              before={<RowIcon name="stats" color="green" />}
              title="Отчёт о скорости"
              subtitle="Если что-то тормозит. Чатов и сообщений в нём нет"
              dividerInset={RowDividerInset.IconCompact}
              onClick={handleSpeedReport}
            />
          </Island>

          <IslandTitle>Настройки функций</IslandTitle>
          <Island>
            <Row
              before={<RowIcon name="copy" color="green" />}
              title="Скопировать"
              subtitle="Чтобы перенести или поделиться. Ключ ИИ не копируется"
              dividerInset={RowDividerInset.IconCompact}
              onClick={handleExport}
            />
            <Row
              before={<RowIcon name="download" color="blue" />}
              title="Загрузить"
              dividerInset={RowDividerInset.IconCompact}
              onClick={handleImport}
            />
            <Row
              before={<RowIcon name="reload" color="red" />}
              title="Сбросить всё"
              dividerInset={RowDividerInset.IconCompact}
              onClick={handleReset}
            />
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
