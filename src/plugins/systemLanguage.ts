import { getActions, getGlobal } from '../global';

import type { ApiLanguage } from '../api/types';

import { LANG_PACK } from '../config';
import { selectSharedSettings } from '../global/selectors/sharedState';
import { callApi } from '../api/gramjs';

// A loose signature keeps this call from instantiating the typed API map
const invokeApi = callApi as unknown as (name: string, args: AnyLiteral) => Promise<ApiLanguage | undefined>;

const DONE_KEY = 'mirokogram-language';
const START_DELAY = 5000;

// The first versions started in English whatever the phone speaks. Done once, so a language chosen by hand stays.
export function followSystemLanguage() {
  if (localStorage.getItem(DONE_KEY)) return;
  const isRussian = navigator.languages.some((code) => code.startsWith('ru'));
  if (!isRussian || selectSharedSettings(getGlobal()).language !== 'en') {
    localStorage.setItem(DONE_KEY, '1');
    return;
  }
  window.setTimeout(switchToRussian, START_DELAY);
}

async function switchToRussian() {
  const language = await invokeApi('fetchLanguage', { langPack: LANG_PACK, langCode: 'ru' }).catch(() => undefined);
  if (!language) return;
  localStorage.setItem(DONE_KEY, '1');
  getActions().applyLanguage({ language });
}
