import { memo, useEffect } from '../../lib/teact/teact';

import buildClassName from '../../util/buildClassName';
import { getAndroidIcon } from '../../plugins/androidIcons';
import {
  closePluginWindow, getPlugins, getPluginWindows, type PluginWindow, sendPluginWindowEvent, subscribeToPlugins,
} from '../../plugins/pluginHost';

import useForceUpdate from '../../hooks/useForceUpdate';

import Button from '../ui/Button';
import Modal from '../ui/Modal';
import PluginViewNode from './PluginViewNode';

import styles from './PluginWindows.module.scss';

const BUTTON_ORDER = ['-3', '-2', '-1'];

// Windows that Android plugins build from views, see `_views.py`
const PluginWindows = () => {
  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToPlugins(forceUpdate), [forceUpdate]);

  function handleClose({ id }: PluginWindow) {
    closePluginWindow(id);
    sendPluginWindowEvent(id, 'close');
  }

  function renderWindow(shown: PluginWindow) {
    const {
      id, pluginId, kind, title, message, buttons, isCancelable, isWide, actions, view, isClosed,
    } = shown;
    const pluginName = getPlugins().find((plugin) => plugin.id === pluginId)?.name;
    const shownButtons = BUTTON_ORDER.filter((key) => buttons[key]);
    return (
      <Modal
        key={id}
        isOpen={!isClosed}
        className={buildClassName(styles.root, styles[kind], isWide && styles.wide)}
        title={kind === 'screen' ? title || pluginName : title || undefined}
        isSlim={kind === 'dialog'}
        hasCloseButton={kind === 'screen'}
        isBackButton={kind === 'screen'}
        noBackdropClose={!isCancelable}
        headerRightToolBar={kind === 'screen' && actions.length ? actions.map((action) => (
          <Button
            key={action.id}
            round
            size="smaller"
            color="translucent"
            iconName={getAndroidIcon(action.icon) || 'more'}
            onClick={() => sendPluginWindowEvent(id, 'button', 0, action.id)}
          />
        )) : undefined}
        onClose={() => handleClose(shown)}
      >
        {kind === 'sheet' && <div className={styles.grip} />}
        {message && <div className={styles.message}>{message}</div>}
        {view && (
          <div className={buildClassName(styles.content, 'custom-scroll')}>
            <PluginViewNode
              node={view}
              parentDirection="column"
              onEvent={(viewId, event, value) => sendPluginWindowEvent(id, event, viewId, value)}
            />
          </div>
        )}
        {Boolean(shownButtons.length) && (
          <div className="dialog-buttons">
            {shownButtons.map((key) => (
              <Button key={key} isText onClick={() => sendPluginWindowEvent(id, 'button', 0, Number(key))}>
                {buttons[key]}
              </Button>
            ))}
          </div>
        )}
        {/* So that a window of a plugin is never taken for a window of Telegram */}
        <div className={styles.owner}>{`Плагин «${pluginName || pluginId}»`}</div>
      </Modal>
    );
  }

  return <>{getPluginWindows().map(renderWindow)}</>;
};

export default memo(PluginWindows);
