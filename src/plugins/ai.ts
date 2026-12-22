import { getFeatureText } from './features';

// The key belongs to the user and stays in this browser: requests go straight to the chosen service

export type AiMessage = { role: 'user' | 'assistant'; text: string };
export type AiAudio = { mimeType: string; base64: string };

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  error?: { message?: string };
};
type OpenAiResponse = {
  choices?: { message?: { content?: string } }[];
  error?: { message?: string } | string;
};

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/';
const GEMINI_DEFAULT_MODEL = 'gemini-flash-latest';
const OPENAI_DEFAULT_URL = 'https://api.openai.com/v1';
const REQUEST_TIMEOUT = 90000;

export function getIsAiReady() {
  return Boolean(getFeatureText('aiKey').trim());
}

export function getIsGemini() {
  return getFeatureText('aiProvider') !== 'openai';
}

export async function askAi(messages: AiMessage[], audio?: AiAudio) {
  const key = getFeatureText('aiKey').trim();
  if (!key) throw new Error('Сначала вставь API-ключ в «Настройках Mirokogram», раздел «ИИ и перевод»');
  const answer = getIsGemini() ? await askGemini(key, messages, audio) : await askOpenAi(key, messages);
  if (!answer?.trim()) throw new Error('ИИ ничего не ответил');
  return answer.trim();
}

async function askGemini(key: string, messages: AiMessage[], audio?: AiAudio) {
  const model = getFeatureText('aiModel').trim() || GEMINI_DEFAULT_MODEL;
  const contents = messages.map(({ role, text }, index) => {
    const parts: object[] = [{ text }];
    if (audio && index === messages.length - 1) {
      parts.push({ inlineData: { mimeType: audio.mimeType, data: audio.base64 } });
    }
    return { role: role === 'user' ? 'user' : 'model', parts };
  });
  const response = await post<GeminiResponse>(
    `${GEMINI_URL}${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': key }, { contents },
  );
  return response.candidates?.[0]?.content?.parts?.map(({ text }) => text || '').join('');
}

async function askOpenAi(key: string, messages: AiMessage[]) {
  const model = getFeatureText('aiModel').trim();
  if (!model) throw new Error('Укажи название модели в «Настройках Mirokogram», раздел «ИИ и перевод»');
  const baseUrl = (getFeatureText('aiUrl').trim() || OPENAI_DEFAULT_URL).replace(/\/+$/, '');
  if (!baseUrl.startsWith('https://')) throw new Error('Адрес сервиса должен начинаться с https://');
  const response = await post<OpenAiResponse>(
    `${baseUrl}/chat/completions`,
    { Authorization: `Bearer ${key}` },
    { model, messages: messages.map(({ role, text }) => ({ role, content: text })) },
  );
  return response.choices?.[0]?.message?.content;
}

async function post<T extends { error?: { message?: string } | string }>(
  url: string, headers: Record<string, string>, body: object,
) {
  let response: Response;
  try {
    response = await window.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });
  } catch (err) {
    throw new Error('Сервис ИИ недоступен: нет сети, он закрыт в твоей стране или не принимает запросы с сайтов', {
      cause: err,
    });
  }
  const json = await response.json().catch(() => undefined) as T | undefined;
  if (!response.ok || !json) {
    const error = json?.error;
    const reason = typeof error === 'string' ? error : error?.message;
    throw new Error(reason || `Ошибка сервиса ИИ: ${response.status}`);
  }
  return json;
}
