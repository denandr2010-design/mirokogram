import type { ChangeEvent } from 'react';
import { memo, useEffect } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import {
  getHasLiveWallpaper, loadLiveWallpaper, removeLiveWallpaper, setLiveWallpaper, subscribeToLiveWallpaper,
} from '../../../plugins/liveWallpaper';

import useFlag from '../../../hooks/useFlag';
import useForceUpdate from '../../../hooks/useForceUpdate';
import useLastCallback from '../../../hooks/useLastCallback';

import Row, { RowDividerInset, RowIcon } from '../../gili/layout/Row';

import styles from './SettingsFeatures.module.scss';

const LiveWallpaperRows = () => {
  const { showNotification } = getActions();
  const [isSaving, markSaving, unmarkSaving] = useFlag();

  const forceUpdate = useForceUpdate();
  useEffect(loadLiveWallpaper, []);
  useEffect(() => subscribeToLiveWallpaper(forceUpdate), [forceUpdate]);

  const handleChange = useLastCallback(async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    markSaving();
    try {
      await setLiveWallpaper(file);
      showNotification({ message: 'Готово, обои уже во всех чатах' });
    } catch (err) {
      showNotification({ message: err instanceof Error ? err.message : String(err) });
    }
    unmarkSaving();
    input.value = '';
  });

  const handleRemove = useLastCallback(() => void removeLiveWallpaper());

  const hasWallpaper = getHasLiveWallpaper();

  return (
    <>
      <div className={styles.fileRow}>
        <Row
          before={<RowIcon name="video" color="purple" />}
          title={isSaving ? 'Сохраняю видео…' : hasWallpaper ? 'Заменить живые обои' : 'Поставить живые обои'}
          subtitle="Видео до 60 МБ, во всех чатах"
          dividerInset={RowDividerInset.IconCompact}
        />
        <input
          type="file"
          accept="video/*"
          className={styles.file}
          aria-label="Видео для живых обоев"
          disabled={isSaving}
          onChange={handleChange}
        />
      </div>
      {hasWallpaper && (
        <Row
          before={<RowIcon name="delete" color="red" />}
          title="Убрать живые обои"
          dividerInset={RowDividerInset.IconCompact}
          onClick={handleRemove}
        />
      )}
    </>
  );
};

export default memo(LiveWallpaperRows);
