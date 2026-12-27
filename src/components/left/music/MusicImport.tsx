import type { ChangeEvent } from 'react';
import { memo, useEffect, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import * as playbackController from '../../../util/audioPlayback/playbackController';
import { IS_ANDROID } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { openSystemFilesDialog } from '../../../util/systemFilesDialog';
import { ZipPasswordError } from '../../../util/unzip';
import { type ImportedSong, parseSongs, readSongFiles } from '../../../plugins/music/songImport';
import {
  forgetSongs, getTaste, importSongs, loadTaste, subscribeToTaste,
} from '../../../plugins/music/taste';
import { playSongs } from '../../../plugins/music/wave';

import useForceUpdate from '../../../hooks/useForceUpdate';
import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';

import styles from './MusicPage.module.scss';

// The user logs in on the pages of the services themselves and brings back a file, never a password
const DATA_URL = 'https://passport.yandex.ru/profile/data';
const CONVERTER_URL = 'https://www.tunemymusic.com/ru/transfer/yandex-music-to-file';
const FILE_ACCEPT = '.zip,.csv,.tsv,.txt,.json,.xml,.m3u,.m3u8,application/zip,text/plain,text/csv';
// The app of the service plays with the account its owner has logged in to there
const WAVE_URL = 'yandexmusic://radio/user/onyourwave?play=true';
const APP_URL = IS_ANDROID
  ? 'https://play.google.com/store/apps/details?id=ru.yandex.music'
  : 'https://apps.apple.com/app/id520797969';
const APP_OPEN_TIMEOUT = 2500;
const PAGE_SIZE = 30;

const MusicImport = () => {
  const { showNotification } = getActions();
  const forceUpdate = useForceUpdate();
  const [lockedFiles, setLockedFiles] = useState<File[]>();
  const [password, setPassword] = useState('');
  const [text, setText] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isAppMissing, setIsAppMissing] = useState(false);
  const { songs } = getTaste();

  useEffect(() => {
    void loadTaste().then(forceUpdate);
    return subscribeToTaste(forceUpdate);
  }, [forceUpdate]);

  const add = useLastCallback((found: ImportedSong[]) => {
    const count = importSongs(found);
    let message = count ? `Перенесено треков: ${count}` : 'Все эти треки уже здесь';
    if (!found.length) message = 'Не нашёл здесь списка треков';
    showNotification({ message });
    return found.length > 0;
  });

  const read = useLastCallback(async (files: File[]) => {
    setIsBusy(true);
    try {
      const found = await readSongFiles(files, password.trim());
      setLockedFiles(undefined);
      setPassword('');
      if (add(found)) setIsFormOpen(false);
    } catch (err) {
      const isLocked = err instanceof ZipPasswordError;
      if (isLocked) setLockedFiles(files);
      if (!isLocked) showNotification({ message: 'Не получилось прочитать файл' });
      else if (password) showNotification({ message: 'Пароль не подошёл' });
    }
    setIsBusy(false);
  });

  const handleFiles = useLastCallback(() => {
    openSystemFilesDialog(FILE_ACCEPT, (e) => {
      const files = Array.from((e.target as HTMLInputElement).files || []);
      if (files.length) void read(files);
    });
  });

  const handleText = useLastCallback(() => {
    if (!add(parseSongs(text))) return;
    setText('');
    setIsFormOpen(false);
  });

  const handlePlay = useLastCallback(async (from: number) => {
    if (isBusy) return;
    setIsBusy(true);
    const isFound = await playSongs(songs.slice(from)).catch(() => false);
    setIsBusy(false);
    if (!isFound) showNotification({ message: 'Не нашёл этих треков в Telegram' });
  });

  // The page can't ask whether the app is there, but it leaves the screen once the app opens
  const handleWave = useLastCallback(() => {
    playbackController.pause();
    setIsAppMissing(false);
    window.setTimeout(() => {
      if (!document.hidden && document.hasFocus()) setIsAppMissing(true);
    }, APP_OPEN_TIMEOUT);
  });

  const isUnlocking = Boolean(lockedFiles && password.trim());

  return (
    <>
      {(isFormOpen || !songs.length) ? (
        <div className={styles.import}>
          <h2>Забери свои треки</h2>
          <p>
            Войди в аккаунт на сайте Яндекса, выбери «Музыка» и нажми «Заказать архив с данными».
            {' '}
            Обычно он готов в течение суток, но бывает и до 30 дней. Пароль от архива будет там же.
          </p>
          <a className={buildClassName(styles.button, styles.primary)} href={DATA_URL} target="_blank" rel="noreferrer">
            Открыть Яндекс
          </a>
          <p>
            Не хочешь ждать: TuneMyMusic собирает плейлист в файл.
            {' '}
            Это сторонний сайт, он не связан ни с Mirokogram, ни с Яндексом.
          </p>
          <a className={styles.button} href={CONVERTER_URL} target="_blank" rel="noreferrer">Открыть TuneMyMusic</a>

          <h2>Открой их здесь</h2>
          {lockedFiles && (
            <input
              className={styles.field}
              value={password}
              placeholder="Пароль от архива"
              autoComplete="off"
              autoCapitalize="off"
              onChange={(e: ChangeEvent<HTMLInputElement>) => setPassword(e.currentTarget.value)}
            />
          )}
          <button
            type="button"
            className={buildClassName(styles.button, styles.primary)}
            disabled={isBusy}
            onClick={isUnlocking ? () => read(lockedFiles!) : handleFiles}
          >
            {isBusy ? 'Читаю…' : isUnlocking ? 'Открыть архив' : 'Выбрать архив или файл'}
          </button>
          <textarea
            className={styles.field}
            value={text}
            rows={3}
            placeholder={'Или вставь список:\nИсполнитель - Трек'}
            onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setText(e.currentTarget.value)}
          />
          {text.trim() && <button type="button" className={styles.button} onClick={handleText}>Добавить список</button>}
        </div>
      ) : (
        <div className={styles.buttons}>
          <button
            type="button"
            className={buildClassName(styles.button, styles.primary)}
            disabled={isBusy}
            onClick={() => handlePlay(0)}
          >
            {isBusy ? 'Ищу треки…' : 'Слушать подряд'}
          </button>
          <button type="button" className={styles.button} onClick={() => setIsFormOpen(true)}>Добавить ещё</button>
        </div>
      )}

      {songs.slice(0, shownCount).map(({ artist, title }, index) => (
        <button
          key={`${artist}|${title}`}
          type="button"
          className={styles.song}
          onClick={() => handlePlay(index)}
        >
          <span>{title}</span>
          <small>{artist}</small>
        </button>
      ))}
      {shownCount < songs.length && (
        <button type="button" className={styles.row} onClick={() => setShownCount(shownCount + PAGE_SIZE * 3)}>
          <Icon name="down" />
          <span className={styles.rowTitle}>
            {'Показать ещё, всего '}
            {songs.length}
          </span>
        </button>
      )}

      <a className={styles.row} href={WAVE_URL} onClick={handleWave}>
        <Icon name="play" />
        <span className={styles.rowText}>
          <span className={styles.rowTitle}>Волна в приложении Яндекса</span>
          <small>Играет там, под твоим аккаунтом</small>
        </span>
      </a>
      {isAppMissing && (
        <p className={styles.hint}>
          Не открылось?
          {' '}
          <a href={APP_URL} target="_blank" rel="noreferrer">Установи Яндекс Музыку</a>
          {' '}
          и войди там в свой аккаунт.
        </p>
      )}
      {Boolean(songs.length) && (
        <button type="button" className={buildClassName(styles.row, styles.danger)} onClick={forgetSongs}>
          <Icon name="delete" />
          <span className={styles.rowTitle}>Убрать перенесённый список</span>
        </button>
      )}
    </>
  );
};

export default memo(MusicImport);
