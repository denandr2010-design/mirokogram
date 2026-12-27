import type { ChangeEvent } from 'react';
import { memo, useState } from '../../../lib/teact/teact';
import { getActions } from '../../../global';

import * as playbackController from '../../../util/audioPlayback/playbackController';
import { IS_ANDROID } from '../../../util/browser/windowEnvironment';
import buildClassName from '../../../util/buildClassName';
import { type MusicEmbed, parseMusicLink, readMusicLinks, saveMusicLinks } from '../../../plugins/music/embeds';

import useLastCallback from '../../../hooks/useLastCallback';

import Icon from '../../common/icons/Icon';

import styles from './MusicPage.module.scss';

// The app of the service plays with the account its owner has logged in to there, so nobody's password gets here
const YANDEX_WAVE_URL = 'yandexmusic://radio/user/onyourwave?play=true';
const YANDEX_APP_URL = IS_ANDROID
  ? 'https://play.google.com/store/apps/details?id=ru.yandex.music'
  : 'https://apps.apple.com/app/id520797969';
const APP_OPEN_TIMEOUT = 2500;

const MusicLinks = () => {
  const { showNotification } = getActions();
  const [links, setLinks] = useState(readMusicLinks);
  const [value, setValue] = useState('');
  const [current, setCurrent] = useState<MusicEmbed | undefined>();
  const [isAppMissing, setIsAppMissing] = useState(false);

  const updateLinks = useLastCallback((next: string[]) => {
    setLinks(next);
    saveMusicLinks(next);
  });

  const open = useLastCallback((embed: MusicEmbed) => {
    playbackController.pause();
    setCurrent(embed);
  });

  // The page can't ask whether the app is there, but it leaves the screen once the app opens
  const handleWave = useLastCallback(() => {
    playbackController.pause();
    setIsAppMissing(false);
    window.setTimeout(() => {
      if (!document.hidden && document.hasFocus()) setIsAppMissing(true);
    }, APP_OPEN_TIMEOUT);
  });

  const add = useLastCallback((text: string) => {
    const embed = parseMusicLink(text);
    if (!embed) {
      showNotification({ message: 'Такую ссылку не открыть. Подойдёт ссылка на трек, альбом или плейлист' });
      return;
    }
    updateLinks([embed.link, ...links.filter((link) => link !== embed.link)]);
    setValue('');
    open(embed);
  });

  const handlePaste = useLastCallback(async () => {
    const text = await navigator.clipboard?.readText().catch(() => undefined);
    if (text) add(text);
  });

  const handleChange = useLastCallback((e: ChangeEvent<HTMLInputElement>) => {
    const { value: next } = e.currentTarget;
    if (parseMusicLink(next)) {
      e.currentTarget.value = '';
      add(next);
      return;
    }
    setValue(next);
  });

  const handleRemove = useLastCallback((link: string) => {
    updateLinks(links.filter((item) => item !== link));
    if (current?.link === link) setCurrent(undefined);
  });

  return (
    <div className={styles.links}>
      <a className={buildClassName(styles.flow, styles.wave)} href={YANDEX_WAVE_URL} onClick={handleWave}>
        <span className={styles.blob} />
        <span className={styles.blob} />
        <span className={styles.blob} />
        <span className={styles.flowText}>
          <span className={styles.flowTitle}>Моя волна</span>
          <span className={styles.flowHint}>Яндекс Музыка, твой аккаунт</span>
        </span>
        <span className={styles.flowPlay}><Icon name="play" /></span>
      </a>
      <p className={styles.linksHint}>
        {isAppMissing ? (
          <>
            Не открылось?
            {' '}
            <a href={YANDEX_APP_URL} target="_blank" rel="noreferrer">Установи Яндекс Музыку</a>
            {' '}
            и войди там в свой аккаунт.
          </>
        ) : 'Включится в приложении Яндекс Музыки под аккаунтом, в который ты там вошёл. '
          + 'Потом вернись сюда, музыка продолжит играть.'}
      </p>
      <div className={styles.search}>
        <Icon name="link" />
        <input value={value} placeholder="Ссылка на трек или плейлист" inputMode="url" onChange={handleChange} />
        <button type="button" aria-label="Вставить" onClick={handlePaste}><Icon name="paste" /></button>
      </div>

      {current && (
        <iframe
          key={current.url}
          className={styles.embed}
          style={`height: ${current.height}px`}
          src={current.url}
          title={current.service}
          allow="autoplay; encrypted-media; clipboard-write; picture-in-picture"
          sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}

      {links.map((link) => {
        const embed = parseMusicLink(link);
        if (!embed) return undefined;
        return (
          <div key={link} className={buildClassName(styles.link, current?.link === link && styles.openedLink)}>
            <button type="button" className={styles.linkText} onClick={() => open(embed)}>
              <span>{embed.service}</span>
              <small>{link.replace(/^https?:\/\/(www\.)?/, '')}</small>
            </button>
            <a href={link} target="_blank" rel="noreferrer" aria-label="Открыть в приложении">
              <Icon name="arrow-right" />
            </a>
            <button type="button" aria-label="Удалить" onClick={() => handleRemove(link)}>
              <Icon name="delete" />
            </button>
          </div>
        );
      })}

      <p className={styles.linksHint}>
        Яндекс Музыка, SoundCloud, YouTube, Spotify, Apple Music и Deezer играют в своих плеерах.
        {' '}
        Здесь они могут дать только отрывок. Чтобы слушать целиком, открой ссылку стрелкой в приложении.
      </p>
    </div>
  );
};

export default memo(MusicLinks);
