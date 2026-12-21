import type { ChangeEvent } from 'react';
import {
  memo, useEffect, useState,
} from '../../../lib/teact/teact';

import type { PluginSettingItem } from '../../../plugins/pluginHost';

import { getPluginSettings, sendPluginSettingsEvent } from '../../../plugins/pluginHost';

import useLastCallback from '../../../hooks/useLastCallback';

import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import SwitchField from '../../gili/templates/SwitchField';
import InputText from '../../ui/InputText';
import Loading from '../../ui/Loading';
import TextArea from '../../ui/TextArea';

import styles from './SettingsPlugins.module.scss';

type OwnProps = {
  pluginId: string;
};

type Page = {
  subId?: number;
  title?: string;
};

const PluginSettingsPanel = ({ pluginId }: OwnProps) => {
  const [stack, setStack] = useState<Page[]>([{}]);
  const [items, setItems] = useState<PluginSettingItem[]>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const page = stack[stack.length - 1];

  const reload = useLastCallback(async () => {
    const nextItems = await getPluginSettings(pluginId, page.subId);
    setItems(nextItems);
  });

  useEffect(() => {
    setItems(undefined);
    setDrafts({});
    void reload();
  }, [pluginId, page, reload]);

  const handleChange = useLastCallback(async (item: PluginSettingItem, value: unknown) => {
    await sendPluginSettingsEvent(pluginId, item.key, value, item.onChange);
    void reload();
  });

  const handleClick = useLastCallback(async (item: PluginSettingItem) => {
    if (item.sub) {
      setStack([...stack, { subId: item.sub, title: item.text }]);
      return;
    }
    if (!item.onClick) return;
    await sendPluginSettingsEvent(pluginId, undefined, undefined, item.onClick);
    void reload();
  });

  const commitDraft = useLastCallback((item: PluginSettingItem) => {
    const draft = drafts[item.key!];
    if (draft === undefined || draft === item.value) return;
    void handleChange(item, draft);
  });

  if (!items) {
    return <div className={styles.settingsLoading}><Loading /></div>;
  }

  function renderItem(item: PluginSettingItem, index: number) {
    switch (item.kind) {
      case 'header':
        return <div key={index} className={styles.settingsHeader}>{item.text}</div>;
      case 'divider':
        return item.text ? <div key={index} className={styles.settingsNote}>{item.text}</div> : undefined;
      case 'switch':
        return (
          <SwitchField
            key={index}
            label={item.text || ''}
            description={item.subtext || undefined}
            checked={Boolean(item.value)}
            onChange={(checked) => handleChange(item, checked)}
          />
        );
      case 'selector':
        return (
          <label key={index} className={styles.settingsField}>
            <span className={styles.settingsLabel}>{item.text}</span>
            <select
              className={styles.settingsSelect}
              value={String(item.value ?? 0)}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => handleChange(item, Number(e.target.value))}
            >
              {item.items?.map((option, optionIndex) => (
                <option key={option} value={String(optionIndex)}>{option}</option>
              ))}
            </select>
          </label>
        );
      case 'input':
      case 'edittext': {
        const value = drafts[item.key!] ?? String(item.value ?? '');
        const onChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
          setDrafts({ ...drafts, [item.key!]: e.target.value });
        };
        return (
          <div key={index} className={styles.settingsField} onBlur={() => commitDraft(item)}>
            {item.multiline ? (
              <TextArea label={item.text} value={value} noReplaceNewlines onChange={onChange} />
            ) : (
              <InputText label={item.text} value={value} noMargin onChange={onChange} />
            )}
            {item.subtext ? <div className={styles.settingsNote}>{item.subtext}</div> : undefined}
          </div>
        );
      }
      case 'text':
        return (
          <Row
            key={index}
            title={item.text || ''}
            subtitle={item.subtext || undefined}
            tone={item.red ? 'destructive' : item.accent ? 'primary' : undefined}
            dividerInset={RowDividerInset.Edge}
            isStatic={!item.onClick && !item.sub}
            onClick={() => handleClick(item)}
          />
        );
      default:
        return undefined;
    }
  }

  return (
    <div className={styles.settingsPanel}>
      {stack.length > 1 ? (
        <Row
          before={<RowIcon name="arrow-left" />}
          title={page.title || 'Назад'}
          dividerInset={RowDividerInset.IconRegular}
          onClick={() => setStack(stack.slice(0, -1))}
        />
      ) : undefined}
      {items.length ? items.map(renderItem) : <div className={styles.settingsNote}>Настроек нет</div>}
    </div>
  );
};

export default memo(PluginSettingsPanel);
