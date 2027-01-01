import { memo, useEffect, useRef, useState } from '../../lib/teact/teact';
import { getActions } from '../../global';

import type { ApiSticker } from '../../api/types';
import { SettingsScreens } from '../../types';

import buildClassName from '../../util/buildClassName';
import { callApi } from '../../api/gramjs';
import {
  getIsAndroidOnly, getPlugins, installPlugin,
} from '../../plugins/pluginHost';
import {
  closePluginOffer, compareVersions, getPluginOffer, subscribeToPluginOffer,
} from '../../plugins/pluginOffer';

import useCurrentOrPrev from '../../hooks/useCurrentOrPrev';
import useLastCallback from '../../hooks/useLastCallback';

import Icon from '../common/icons/Icon';
import StickerView from '../common/StickerView';
import SwitchField from '../gili/templates/SwitchField';
import Button from '../ui/Button';
import Link from '../ui/Link';
import Modal from '../ui/Modal';

import styles from './PluginInstallSheet.module.scss';

const ICON_SIZE = 88;
const ICON_REGEX = /^(\w+)\/(\d+)$/;
const USERNAME_REGEX = /(@[a-z]\w{3,31})/i;

async function loadIcon(icon: string) {
  const match = icon.match(ICON_REGEX);
  if (!match) return undefined;
  const set = await callApi('fetchStickers', { stickerSetInfo: { shortName: match[1] } });
  return set?.stickers[Number(match[2])];
}

const PluginInstallSheet = () => {
  const { showNotification, openChatByUsername } = getActions();

  const iconRef = useRef<HTMLDivElement>();
  const [offer, setOffer] = useState(getPluginOffer);
  const [icon, setIcon] = useState<ApiSticker>();
  const [isEnabled, setIsEnabled] = useState(true);
  const shown = useCurrentOrPrev(offer, true);
  const plugin = shown?.plugin;

  useEffect(() => subscribeToPluginOffer(() => setOffer(getPluginOffer())), []);

  useEffect(() => {
    if (!offer) return undefined;

    let isObsolete = false;
    setIcon(undefined);
    setIsEnabled(getPlugins().find(({ id }) => id === offer.plugin.id)?.isEnabled ?? true);
    // Without the sticker a common icon stays
    if (offer.plugin.icon) {
      loadIcon(offer.plugin.icon).then((sticker) => {
        if (!isObsolete) setIcon(sticker);
      }).catch(() => undefined);
    }
    return () => {
      isObsolete = true;
    };
  }, [offer]);

  const handleInstall = useLastCallback(() => {
    if (!offer) return;
    const { name, code } = offer.plugin;
    closePluginOffer();
    installPlugin(code, undefined, isEnabled);
    showNotification({
      message: `Плагин «${name}» установлен`,
      actionText: 'Открыть',
      action: { action: 'openSettingsScreen', payload: { screen: SettingsScreens.Plugins } },
    });
  });

  const handleSaveFile = useLastCallback(() => {
    offer?.onSaveFile();
    closePluginOffer();
  });

  if (!plugin) return undefined;

  const installed = getPlugins().find(({ id }) => id === plugin.id);
  const difference = installed ? compareVersions(plugin.version, installed.version) : 0;
  const isSame = installed?.code === plugin.code;

  function renderInstalled() {
    if (!installed) return undefined;
    if (isSame) return 'Этот плагин уже установлен';
    const version = installed.version ? ` ${installed.version}` : '';
    if (difference < 0) return `У тебя стоит версия новее:${version}. Настройки сохранятся`;
    return `Сейчас стоит версия${version || ' без номера'}. Настройки сохранятся`;
  }

  const installedText = renderInstalled();
  const buttonText = !installed ? 'Установить' : isSame || difference === 0 ? 'Переустановить'
    : difference > 0 ? 'Обновить' : 'Вернуть старую версию';

  return (
    <Modal
      isOpen={Boolean(offer)}
      className={styles.root}
      isSlim
      hasAbsoluteCloseButton
      onClose={closePluginOffer}
    >
      <div ref={iconRef} className={styles.icon}>
        {icon ? (
          <StickerView containerRef={iconRef} sticker={icon} size={ICON_SIZE} shouldLoop shouldPreloadPreview />
        ) : <Icon name="bots" />}
      </div>
      <div className={styles.name} dir="auto">{plugin.name}</div>
      <div className={styles.details} dir="auto">
        {plugin.version && <span>{`Версия ${plugin.version}`}</span>}
        {plugin.author && (
          <span>
            {plugin.author.split(USERNAME_REGEX).map((part) => (USERNAME_REGEX.test(part) ? (
              <Link
                isPrimary
                onClick={() => {
                  closePluginOffer();
                  openChatByUsername({ username: part.slice(1) });
                }}
              >
                {part}
              </Link>
            ) : part))}
          </span>
        )}
      </div>
      {plugin.description && (
        <div className={buildClassName(styles.description, 'custom-scroll')} dir="auto">{plugin.description}</div>
      )}
      {installedText && <div className={styles.note}>{installedText}</div>}
      {getIsAndroidOnly(plugin) && (
        <div className={buildClassName(styles.note, styles.warning)}>
          Плагин меняет само приложение для Android, поэтому здесь может работать не целиком или не работать совсем
        </div>
      )}
      <div className={styles.switch}>
        <SwitchField label="Включить после установки" checked={isEnabled} onChange={setIsEnabled} />
      </div>
      <Button className={styles.button} onClick={handleInstall}>{buttonText}</Button>
      <Button className={styles.button} isText onClick={handleSaveFile}>Скачать файл</Button>
      <div className={styles.trust}>
        Плагин сможет читать и отправлять сообщения, менять вид приложения и твой статус «в сети».
        Ставь только от тех, кому доверяешь.
      </div>
    </Modal>
  );
};

export default memo(PluginInstallSheet);
