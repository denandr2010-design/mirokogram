import type { ChangeEvent } from 'react';
import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import { copyTextToClipboard } from '../../../util/clipboard';
import { clearDeletedMessages, loadDeletedMessages } from '../../../plugins/deletedMessages';
import {
  exportFeatures, type Feature, FEATURE_SECTIONS, getFeatureNumber, getFeatureText, getIsFeatureOn, importFeatures,
  resetFeatures, setFeature, subscribeToFeatures,
} from '../../../plugins/features';
import { askInDialog, showPluginDialog } from '../../../plugins/pluginHost';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset } from '../../gili/layout/Row';
import Slider from '../../gili/primitives/Slider';
import SliderField from '../../gili/templates/SliderField';
import SwitchField from '../../gili/templates/SwitchField';
import InputText from '../../ui/InputText';
import TextArea from '../../ui/TextArea';
import ChoiceRow from './ChoiceRow';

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

  function renderFeature(feature: Feature) {
    const { key, title, description } = feature;

    switch (feature.type) {
      case 'switch':
        return (
          <SwitchField
            key={key}
            label={title}
            description={description}
            checked={getIsFeatureOn(key)}
            onChange={(isChecked) => setFeature(key, isChecked)}
          />
        );
      case 'select':
        return (
          <ChoiceRow
            key={key}
            title={title}
            options={feature.options.map(([, label]) => label)}
            selectedIndex={Math.max(0, feature.options.findIndex(([value]) => value === getFeatureText(key)))}
            onChange={(index) => setFeature(key, feature.options[index][0])}
          />
        );
      case 'slider': {
        const value = getFeatureNumber(key, feature.defaultValue);
        return (
          <div key={key}>
            <SliderField label={title} value={`${value}${feature.unit}`}>
              <Slider
                min={feature.min}
                max={feature.max}
                step={feature.step}
                value={value}
                onChange={(newValue) => setFeature(key, newValue)}
              />
            </SliderField>
          </div>
        );
      }
      case 'text':
        return (
          <div key={key} className={styles.field}>
            <div className={styles.textTitle}>{title}</div>
            {description && <div className={styles.textDescription}>{description}</div>}
            <TextArea
              value={getFeatureText(key)}
              placeholder={feature.placeholder}
              onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setFeature(key, e.currentTarget.value)}
              noReplaceNewlines
            />
          </div>
        );
    }
  }

  const lowerQuery = query.trim().toLowerCase();
  const sections = FEATURE_SECTIONS.map((section) => ({
    ...section,
    features: section.features.filter(({ title, description }) => (
      `${title} ${description || ''}`.toLowerCase().includes(lowerQuery)
    )),
  })).filter(({ features }) => features.length);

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

      {sections.map(({ title, features }) => (
        <>
          <IslandTitle>{title}</IslandTitle>
          <Island key={title}>{features.map(renderFeature)}</Island>
        </>
      ))}
      {!sections.length && <IslandDescription>Такой функции пока нет</IslandDescription>}

      {getIsFeatureOn('keepDeleted') && !lowerQuery && (
        <Island>
          <Row title="Удалённые сообщения" dividerInset={RowDividerInset.Edge} onClick={handleShowDeleted} />
        </Island>
      )}

      <IslandTitle>Настройки функций</IslandTitle>
      <Island>
        <Row
          title="Скопировать"
          subtitle="Чтобы перенести или поделиться"
          dividerInset={RowDividerInset.Edge}
          onClick={handleExport}
        />
        <Row title="Загрузить" dividerInset={RowDividerInset.Edge} onClick={handleImport} />
        <Row title="Сбросить всё" dividerInset={RowDividerInset.Edge} onClick={handleReset} />
      </Island>
      <IslandDescription>
        Функции работают только на этом устройстве. Часть изменений в открытом чате видна после повторного входа в него.
      </IslandDescription>
    </div>
  );
};

export default memo(SettingsFeatures);
