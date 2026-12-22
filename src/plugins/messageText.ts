import { getActions } from '../global';

import type { ApiMessage } from '../api/types';
import { ApiMediaFormat } from '../api/types';

import { getMediaHash } from '../global/helpers';
import { copyTextToClipboard } from '../util/clipboard';
import * as mediaLoader from '../util/mediaLoader';
import { askAi, getIsGemini } from './ai';
import { getAllFeatures, getFeatureText } from './features';
import { showPluginDialog } from './pluginHost';

const GOOGLE_URL = 'https://translate.googleapis.com/translate_a/single';
const DEFAULT_VOICE_TYPE = 'audio/ogg';

export function translateMessage(message: ApiMessage) {
  void showResult('Перевод', () => translate(message.content.text!.text));
}

export function transcribeMessage(message: ApiMessage) {
  void showResult('Расшифровка', () => transcribe(message));
}

async function showResult(title: string, load: () => Promise<string>) {
  const { showNotification } = getActions();
  showNotification({ message: 'Секунду…' });
  let text: string;
  try {
    text = await load();
  } catch (err) {
    showNotification({ message: err instanceof Error ? err.message : String(err) });
    return;
  }
  const { button } = await showPluginDialog({
    title, message: text, positive: 'Закрыть', neutral: 'Скопировать',
  });
  if (button === -3) copyTextToClipboard(text);
}

async function translate(text: string) {
  const target = getFeatureText('translateTo') || 'ru';
  if (getFeatureText('translator') === 'ai') {
    const feature = getAllFeatures().find(({ key }) => key === 'translateTo');
    const language = feature?.type === 'select'
      ? feature.options.find(([value]) => value === getFeatureText('translateTo'))?.[1] : undefined;
    return askAi([{
      role: 'user',
      text: `Переведи текст. Язык перевода: ${language || 'Русский'}. `
        + `Ответь только переводом, сохрани абзацы.\n\n${text}`,
    }]);
  }

  try {
    const response = await window.fetch(GOOGLE_URL, {
      method: 'POST',
      body: new URLSearchParams({ client: 'gtx', sl: 'auto', tl: target, dt: 't', q: text }),
    });
    const json = await response.json() as [[string][]];
    return json[0].map(([part]) => part || '').join('');
  } catch {
    throw new Error('Google Переводчик не ответил. Можно выбрать «Мой ИИ» в настройках перевода');
  }
}

async function transcribe(message: ApiMessage) {
  if (!getIsGemini()) throw new Error('Голосовые понимает только Gemini: выбери его в разделе «ИИ и перевод»');
  const hash = getMediaHash(message.content.voice!, 'download')!;
  const url = await mediaLoader.fetch(hash, ApiMediaFormat.BlobUrl);
  const blob = await (await window.fetch(url)).blob();
  const text = 'Запиши дословно, что сказано в голосовом сообщении, на языке оригинала. Ответь только текстом.';
  return askAi([{ role: 'user', text }], {
    mimeType: blob.type.startsWith('audio/') ? blob.type : DEFAULT_VOICE_TYPE,
    base64: await readBase64(blob),
  });
}

function readBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
