import type { ApiAudio } from '../../api/types';

// Chats keep ringtones, sound effects and recordings of voices next to songs

const MIN_SONG_DURATION = 60;
const MAX_SONG_DURATION = 15 * 60;
// Real songs have such words in their names too, but they are longer
const MAX_SOUND_DURATION = 150;

const EXTENSION_REGEX = /\.[a-z\d]{2,4}$/i;
const SOUND_REGEX = buildRegex([
  'вибр\\p{L}*', 'звуки?', 'звуков\\p{L}+', 'sounds?', 'эффекты?', 'effects?',
  'уведомлени\\p{L}*', 'notifications?', 'будильник\\p{L}*', 'alarm', 'сигнал\\p{L}*', 'гудок', 'гудки', 'сирен\\p{L}*',
  'beep', 'vibrat\\p{L}*', 'мем\\p{L}?', 'memes?', 'прикол\\p{L}*', 'пранк\\p{L}*', 'смех', 'крик', 'отрыв\\p{L}+',
  'нарезк\\p{L}*', 'заставк\\p{L}*', 'jingle',
]);
const NOT_SONG_REGEX = buildRegex([
  'рингтон\\p{L}*', 'ringtones?', 'sfx', 'sound effects?', 'звук (?:уведомлени\\p{L}|смс|сообщени\\p{L})',
  'диктофон\\p{L}*', 'голосов\\p{L}+',
  'запис\\p{L} (?:звонка|разговора|голоса|экрана)', 'call recording', 'подкаст\\p{L}*',
  'podcast', 'аудиокниг\\p{L}*', 'audiobook', 'лекци\\p{L}+', 'глава \\d+', 'урок \\d+', 'озвучк\\p{L}*',
]);
// Names given by recorders and messengers: a word or nothing, then only numbers
const RECORD_REGEX = new RegExp(
  '^(?:aud|ptt|audio|voice|rec|record(?:ing)?|new recording|запись|новая запись|голос|аудио|звук|call|звонок|file|файл'
  + '|track|трек|document|video|видео|msg|tmp|untitled|без названия)?(?:[\\s_\\-\\d().:#]|wa(?=\\d))*$', 'iu',
);

export function getIsSong(audio: ApiAudio) {
  const { duration, performer } = audio;
  if (duration && duration < MIN_SONG_DURATION) return false;
  const name = (audio.title || audio.fileName).replace(EXTENSION_REGEX, '');
  if (!performer && RECORD_REGEX.test(name)) return false;
  const words = `${performer || ''} ${name}`;
  if (NOT_SONG_REGEX.test(words)) return false;
  return duration > MAX_SOUND_DURATION || !SOUND_REGEX.test(words);
}

/** Mixes and concerts of an hour are music, but they don't belong between songs */
export function getIsForWave(audio: ApiAudio) {
  return getIsSong(audio) && audio.duration <= MAX_SONG_DURATION;
}

// `\b` knows only latin letters
function buildRegex(words: string[]) {
  return new RegExp(`(?<![\\p{L}\\d])(?:${words.join('|')})(?![\\p{L}\\d])`, 'iu');
}
