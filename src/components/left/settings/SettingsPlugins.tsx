import type { ChangeEvent } from 'react';
import {
  memo, useEffect, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal } from '../../../global';

import type { PluginInfo } from '../../../plugins/pluginHost';

import { selectCurrentMessageList } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import {
  askInDialog,
  clickPluginMenuItem,
  getIsAndroidOnly,
  getPluginMenuItems,
  getPluginRuntime,
  getPlugins,
  installPlugin,
  installPluginFromUrl,
  removePlugin,
  setPluginEnabled,
  subscribeToPlugins,
  takeOpenedPluginId,
} from '../../../plugins/pluginHost';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useHistoryBack from '../../../hooks/useHistoryBack';
import useLastCallback from '../../../hooks/useLastCallback';

import Island, { IslandDescription, IslandTitle } from '../../gili/layout/Island';
import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';
import SwitchField from '../../gili/templates/SwitchField';
import Button from '../../ui/Button';
import InputText from '../../ui/InputText';
import TextArea from '../../ui/TextArea';
import PluginSettingsPanel from './PluginSettingsPanel';

import styles from './SettingsPlugins.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type CatalogEntry = {
  file: string;
  name: string;
  description?: string;
};

const CATALOG_URL = './plugins/index.json';
const DOCS_URL = 'https://github.com/denandr2010-design/mirokogram/blob/master/public/plugins/README.md';

// The whole traceback is in the logs
function getErrorSummary(error: string) {
  return error.trim().split('\n').pop();
}

const SettingsPlugins = ({ isActive, onReset }: OwnProps) => {
  const { showNotification } = getActions();

  const forceUpdate = useForceUpdate();
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [openedLogsId, setOpenedLogsId] = useState<string>();
  const [openedSettingsId, setOpenedSettingsId] = useState<string | undefined>(takeOpenedPluginId);

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  useEffect(() => subscribeToPlugins(forceUpdate), [forceUpdate]);

  useEffect(() => {
    fetch(CATALOG_URL)
      .then((response) => (response.ok ? response.json() : []))
      .then((entries: CatalogEntry[]) => setCatalog(entries))
      .catch(() => undefined);
  }, []);

  const plugins = getPlugins();

  const runInstall = useLastCallback(async (install: () => PluginInfo | Promise<PluginInfo>) => {
    setIsBusy(true);
    try {
      const plugin = await install();
      showNotification({ message: `Плагин «${plugin.name}» установлен` });
      return true;
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
      return false;
    } finally {
      setIsBusy(false);
    }
  });

  const handleInstallUrl = useLastCallback(async () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    if (await runInstall(() => installPluginFromUrl(trimmed))) setUrl('');
  });

  const handleInstallCode = useLastCallback(async () => {
    if (!code.trim()) return;
    if (await runInstall(() => installPlugin(code))) setCode('');
  });

  const handleFileChange = useLastCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    void runInstall(() => installPlugin(text));
  });

  const handleInstallFromCatalog = useLastCallback((entry: CatalogEntry) => {
    const entryUrl = new URL(`./plugins/${entry.file}`, window.location.href).href;
    void runInstall(() => installPluginFromUrl(entryUrl));
  });

  const handleRemove = useLastCallback(async (plugin: PluginInfo) => {
    if (!await askInDialog(`Удалить плагин «${plugin.name}»?`, 'Удалить')) return;
    removePlugin(plugin.id);
  });

  const handleUpdate = useLastCallback((plugin: PluginInfo) => {
    if (!plugin.sourceUrl) return;
    void runInstall(() => installPluginFromUrl(plugin.sourceUrl!));
  });

  function renderPlugin(plugin: PluginInfo) {
    const state = getPluginRuntime(plugin.id);
    const title = plugin.version ? `${plugin.name} ${plugin.version}` : plugin.name;
    const details = [plugin.description, plugin.author && `Автор: ${plugin.author}`].filter(Boolean).join('\n');
    const areLogsOpen = openedLogsId === plugin.id;
    const areSettingsOpen = openedSettingsId === plugin.id;
    const pluginMenuItems = getPluginMenuItems().filter((item) => item.pluginId === plugin.id);
    const typeLabel = plugin.lang === 'python' ? 'Python · exteraGram' : 'JavaScript';

    return (
      <Island key={plugin.id}>
        <SwitchField
          label={title}
          description={[typeLabel, details].filter(Boolean).join('\n')}
          checked={plugin.isEnabled}
          onChange={(checked) => setPluginEnabled(plugin.id, checked)}
        />
        {plugin.isEnabled && state?.commands.length ? (
          <div className={styles.commands}>
            {state.commands.map((command) => (
              <div key={command.name} className={styles.command}>
                <span className={styles.commandName}>{`.${command.name}`}</span>
                {command.description ? ` — ${command.description}` : undefined}
              </div>
            ))}
          </div>
        ) : undefined}
        {getIsAndroidOnly(plugin) ? (
          <div className={styles.warning}>
            Этот плагин меняет само приложение для Android, а на сайте такого кода нет. Поэтому здесь он может работать
            не целиком или совсем ничего не делать.
          </div>
        ) : undefined}
        {plugin.isEnabled && state?.error ? (
          <div className={styles.error}>
            Ошибка:
            {' '}
            {getErrorSummary(state.error)}
          </div>
        ) : undefined}
        {plugin.isEnabled && state?.hasSettings ? (
          <Row
            before={<RowIcon name="settings" />}
            title={areSettingsOpen ? 'Скрыть настройки' : 'Настройки'}
            dividerInset={RowDividerInset.IconRegular}
            onClick={() => setOpenedSettingsId(areSettingsOpen ? undefined : plugin.id)}
          />
        ) : undefined}
        {plugin.isEnabled && areSettingsOpen ? <PluginSettingsPanel pluginId={plugin.id} /> : undefined}
        {plugin.isEnabled ? pluginMenuItems.map((item) => (
          <Row
            key={item.itemId}
            before={<RowIcon name={item.type === 'MESSAGE_CONTEXT_MENU' ? 'bot-commands-filled' : 'play'} />}
            title={item.text}
            subtitle={item.type === 'MESSAGE_CONTEXT_MENU' ? 'В меню сообщения (долгое нажатие)' : item.subtext}
            dividerInset={RowDividerInset.IconRegular}
            isStatic={item.type === 'MESSAGE_CONTEXT_MENU'}
            onClick={() => {
              if (item.type === 'MESSAGE_CONTEXT_MENU') return;
              clickPluginMenuItem(item, { chatId: selectCurrentMessageList(getGlobal())?.chatId });
            }}
          />
        )) : undefined}
        {areLogsOpen ? (
          <pre className={buildClassName(styles.logs, 'mg-expand')}>
            {state?.logs.length ? state.logs.join('\n') : 'Логов пока нет'}
          </pre>
        ) : undefined}
        <Row
          before={<RowIcon name="document" />}
          title={areLogsOpen ? 'Скрыть логи' : 'Логи'}
          dividerInset={RowDividerInset.IconRegular}
          onClick={() => setOpenedLogsId(areLogsOpen ? undefined : plugin.id)}
        />
        {plugin.sourceUrl ? (
          <Row
            before={<RowIcon name="cloud-download" />}
            title="Обновить"
            dividerInset={RowDividerInset.IconRegular}
            disabled={isBusy}
            onClick={() => handleUpdate(plugin)}
          />
        ) : undefined}
        <Row
          before={<RowIcon name="delete" />}
          title="Удалить"
          tone="destructive"
          dividerInset={RowDividerInset.IconRegular}
          onClick={() => handleRemove(plugin)}
        />
      </Island>
    );
  }

  const installedIds = new Set(plugins.map((plugin) => plugin.id));
  const catalogToShow = catalog.filter((entry) => !installedIds.has(entry.file.replace(/\.js$/, '')));

  return (
    <div className="settings-content custom-scroll">
      <div className="settings-content-header no-border">
        <p className="settings-item-description pt-3" dir="auto">
          Подойдут плагины exteraGram (.plugin) и JS. Ключи аккаунта им не видны, но читать и отправлять сообщения они
          могут, поэтому ставь только те, которым доверяешь.
        </p>
      </div>

      {plugins.length ? (
        <>
          <IslandTitle>Установленные</IslandTitle>
          {plugins.map(renderPlugin)}
        </>
      ) : undefined}

      {catalogToShow.length ? (
        <>
          <IslandTitle>Каталог</IslandTitle>
          <Island>
            {catalogToShow.map((entry) => (
              <Row
                key={entry.file}
                before={<RowIcon name="add" />}
                title={entry.name}
                subtitle={entry.description}
                dividerInset={RowDividerInset.IconRegular}
                disabled={isBusy}
                onClick={() => handleInstallFromCatalog(entry)}
              />
            ))}
          </Island>
        </>
      ) : undefined}

      <IslandTitle>Установить по ссылке</IslandTitle>
      <Island>
        <div className={styles.form}>
          <InputText
            value={url}
            placeholder="https://.../plugin.plugin"
            inputMode="url"
            noMargin
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button size="smaller" disabled={isBusy || !url.trim()} onClick={handleInstallUrl}>
            Установить
          </Button>
        </div>
      </Island>
      <IslandDescription>
        Подойдёт прямая ссылка на файл .plugin или .js, например с raw.githubusercontent.com.
      </IslandDescription>

      <IslandTitle>Другие способы</IslandTitle>
      <Island>
        <div className={styles.fileRow}>
          <Row
            before={<RowIcon name="document" />}
            title="Выбрать файл .plugin или .js"
            dividerInset={RowDividerInset.IconRegular}
            disabled={isBusy}
          />
          <input
            type="file"
            className={styles.fileInput}
            disabled={isBusy}
            aria-label="Выбрать файл .plugin или .js"
            onChange={handleFileChange}
          />
        </div>
        <div className={styles.form}>
          <TextArea
            value={code}
            placeholder={'// @name Мой плагин\ntg.command(\'hi\', \'Привет\', () => \'Привет!\');'}
            className={styles.codeInput}
            noReplaceNewlines
            onChange={(e) => setCode(e.target.value)}
          />
          <Button size="smaller" disabled={isBusy || !code.trim()} onClick={handleInstallCode}>
            Установить код
          </Button>
        </div>
      </Island>
      <IslandDescription>
        Плагины exteraGram работают через переходник: всё, что меняет интерфейс Android или перехватывает
        Java-методы, на сайте недоступно. Первый запуск Python занимает несколько секунд. Как писать свои
        плагины —
        {' '}
        <a href={DOCS_URL} target="_blank" rel="noopener noreferrer">инструкция</a>
        .
        {' '}
        Поддержка плагинов в формате exteraGram основана на
        {' '}
        <a href="https://github.com/exteraSquad/exteraGram" target="_blank" rel="noopener noreferrer">exteraGram</a>
        .
      </IslandDescription>
    </div>
  );
};

export default memo(SettingsPlugins);
