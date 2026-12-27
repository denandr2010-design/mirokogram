// Services that let others play their music only in a player of their own

export type MusicEmbed = { link: string; url: string; service: string; height: number };

const STORAGE_KEY = 'mirokogram-music-links';
const MAX_LINKS = 50;
const SPOTIFY_REGEX = /\/(track|album|playlist|artist|episode|show)\/(\w+)/;
const DEEZER_REGEX = /\/(track|album|playlist)\/(\d+)/;

export function parseMusicLink(text: string): MusicEmbed | undefined {
  const link = text.match(/https?:\/\/\S+/)?.[0] || (text.includes('.') ? `https://${text.trim()}` : '');
  if (!URL.canParse(link)) return undefined;
  const { hostname, pathname, searchParams } = new URL(link);
  const host = hostname.replace(/^(www|m)\./, '');
  const build = (service: string, url: string | undefined | null, height: number) => (
    url ? { link, url, service, height } : undefined
  );

  if (/^music\.yandex\.(ru|by|kz|uz|com)$/.test(host)) {
    return build('Яндекс Музыка', getYandexUrl(pathname), pathname.includes('/track/') ? 180 : 450);
  }
  if (host === 'open.spotify.com') {
    const [, type, id] = pathname.match(SPOTIFY_REGEX) || [];
    return build('Spotify', type && `https://open.spotify.com/embed/${type}/${id}`, type === 'track' ? 152 : 352);
  }
  if (host === 'soundcloud.com' || host === 'on.soundcloud.com') {
    const isPlaylist = pathname.includes('/sets/');
    return build('SoundCloud', `https://w.soundcloud.com/player/?${new URLSearchParams({
      url: link, visual: 'false', show_teaser: 'false',
    }).toString()}`, isPlaylist ? 450 : 166);
  }
  if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtu.be') {
    const list = searchParams.get('list');
    const id = host === 'youtu.be' ? pathname.slice(1)
      : searchParams.get('v') || pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/)?.[1];
    const address = id ? `${encodeURIComponent(id)}${list ? `?list=${encodeURIComponent(list)}` : ''}`
      : list && `videoseries?list=${encodeURIComponent(list)}`;
    return build('YouTube', address && `https://www.youtube.com/embed/${address}`, 220);
  }
  if (host === 'music.apple.com') {
    const isSong = searchParams.has('i') || pathname.includes('/song/');
    return build('Apple Music', `https://embed.music.apple.com${pathname}${new URL(link).search}`, isSong ? 175 : 450);
  }
  if (host === 'deezer.com') {
    const [, type, id] = pathname.match(DEEZER_REGEX) || [];
    return build('Deezer', type && `https://widget.deezer.com/widget/dark/${type}/${id}`, type === 'track' ? 150 : 350);
  }
  return undefined;
}

export function readMusicLinks(): string[] {
  try {
    const links = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') as unknown;
    return Array.isArray(links) ? links.filter((link) => typeof link === 'string') : [];
  } catch {
    return [];
  }
}

export function saveMusicLinks(links: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(links.slice(0, MAX_LINKS)));
  } catch {
    // The links then last until the app is closed
  }
}

function getYandexUrl(pathname: string) {
  const track = pathname.match(/\/track\/(\d+)/)?.[1];
  const album = pathname.match(/\/album\/(\d+)/)?.[1];
  const [, user, playlist] = pathname.match(/\/users\/([^/]+)\/playlists\/(\d+)/) || [];
  const target = track ? `track/${track}${album ? `/${album}` : ''}` : album ? `album/${album}`
    : user && `playlist/${user}/${playlist}`;
  return target && `https://music.yandex.ru/iframe/#${target}`;
}
