import { getActions } from '../../global';

import { askInDialog } from '../pluginHost';
import { getIsMarkMissing, shareMark } from './sharedLooks';

// Others learn about a user of Mirokogram only from a message in the open group, and a message may be sent on behalf
// of a person only when they have agreed to it. So it is asked once, right after the start

const STORAGE_KEY = 'mg-badge-answer';
const QUESTION = 'Рядом с твоим именем появится галка, и её увидят все, кто сидит в Mirokogram.\n\nДля этого от твоего '
  + 'имени уйдёт одно короткое сообщение в открытую группу @mirokogram_looks. Её может открыть кто угодно, и там '
  + 'видно, что ты пользуешься Mirokogram. Убрать можно в любой момент: «Настройки Mirokogram → Мой профиль → Показ».';

const listeners = new Set<NoneToVoidFunction>();
let isAnswered = Boolean(localStorage.getItem(STORAGE_KEY));
let isBusy = false;

export function getIsBadgeOffered() {
  return !isAnswered && !isBusy && getIsMarkMissing();
}

export function subscribeToBadgeOffer(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function closeBadgeOffer() {
  isAnswered = true;
  localStorage.setItem(STORAGE_KEY, '1');
  listeners.forEach((listener) => listener());
}

export async function acceptBadgeOffer() {
  if (isBusy || !await askInDialog(QUESTION, 'Показать галку')) return;
  isBusy = true;
  listeners.forEach((listener) => listener());
  try {
    await shareMark();
    closeBadgeOffer();
    getActions().showNotification({ message: 'Готово. Другие увидят галку в течение 10 минут' });
  } catch (err) {
    getActions().showNotification({ message: err instanceof Error ? err.message : String(err) });
  }
  isBusy = false;
  listeners.forEach((listener) => listener());
}
