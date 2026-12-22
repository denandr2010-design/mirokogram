import type { ILyricsTag } from 'music-metadata';

import { fetchBlob } from './files';

type AudioMetadata = {
  title?: string;
  performer?: string;
  duration?: number;
  coverUrl?: string;
  lyrics?: string;
};

export async function parseAudioMetadata(url: string): Promise<AudioMetadata> {
  const { parseBlob, selectCover } = await import('music-metadata');
  const blob = await fetchBlob(url);
  const metadata = await parseBlob(blob);
  const { common: { title, artist, picture, lyrics }, format: { duration } } = metadata;

  const cover = selectCover(picture);
  const coverBlob = cover ? new Blob([cover.data as Uint8Array<ArrayBuffer>], { type: cover.format }) : undefined;
  const coverUrl = coverBlob ? URL.createObjectURL(coverBlob) : undefined;

  return {
    title,
    performer: artist,
    duration,
    coverUrl,
    lyrics: lyrics?.map(getLyricsText).find(Boolean),
  };
}

function getLyricsText({ text, syncText }: ILyricsTag) {
  const synced = syncText?.filter(({ timestamp }) => timestamp !== undefined).map((line) => {
    const seconds = line.timestamp! / 1000;
    return `[${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2)}]${line.text}`;
  });
  return synced?.length ? synced.join('\n') : text;
}
