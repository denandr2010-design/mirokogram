import { getActions, getGlobal } from '../../global';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../../config';
import { fetchChatByUsername } from '../../global/actions/api/chats';
import { isUserBot } from '../../global/helpers';
import { selectUser } from '../../global/selectors';
import { askInDialog, showPluginDialog } from '../pluginHost';
import { getIsStoreOwner, getIsTester, getOwnerId, setTester } from './sharedLooks';

// The badge of a tester is given and taken only by the creator of Mirokogram

const NAMES_KEY = 'mirokogram-tester-names';
const POSITIVE = -1;
const INPUT_ID = 1;

export function getCanMakeTester(userId: string) {
  const user = selectUser(getGlobal(), userId);
  return getIsStoreOwner() && Boolean(user) && !isUserBot(user)
    && userId !== getOwnerId() && userId !== SERVICE_NOTIFICATIONS_USER_ID;
}

/** Those who are in the list may be missing from the loaded chats, so their names are kept on this device */
export function getTesterName(userId: string) {
  const user = selectUser(getGlobal(), userId);
  return [user?.firstName, user?.lastName].filter(Boolean).join(' ') || readNames()[userId] || `ID ${userId}`;
}

export async function toggleTester(userId: string) {
  const { showNotification } = getActions();
  const name = getTesterName(userId);
  const wasTester = getIsTester(userId);
  const isConfirmed = await askInDialog(
    wasTester ? `Забрать значок тестера? У кого: ${name}.`
      : `Выдать значок тестера? Кому: ${name}. Значок увидят все, кто пользуется Mirokogram.`,
    wasTester ? 'Забрать' : 'Выдать',
  );
  if (!isConfirmed) return;

  try {
    await setTester(userId, !wasTester);
    saveName(userId, wasTester ? undefined : name);
    showNotification({
      message: wasTester ? `${name} больше не тестер` : `${name} теперь тестер. Другие увидят это в течение 10 минут`,
    });
  } catch (err) {
    showNotification({ message: err instanceof Error ? err.message : String(err) });
  }
}

export async function askForTester() {
  const { showNotification } = getActions();
  const { button, values } = await showPluginDialog({
    title: 'Новый тестер',
    fields: [{ kind: 'input', id: INPUT_ID, hint: '@имя в Telegram' }],
    positive: 'Найти',
    negative: 'Отмена',
  });
  const username = String(values?.[INPUT_ID] || '').trim().replace(/^(?:https?:\/\/)?t\.me\/|^@/i, '');
  if (button !== POSITIVE || !username) return;

  const chat = /^\w{3,32}$/.test(username) ? await fetchChatByUsername(getGlobal(), username) : undefined;
  if (!chat || !getCanMakeTester(chat.id)) {
    showNotification({ message: chat ? 'Этому аккаунту значок выдать нельзя' : `Не нашёл @${username}` });
    return;
  }
  if (getIsTester(chat.id)) {
    showNotification({ message: `${getTesterName(chat.id)} уже тестер` });
    return;
  }
  await toggleTester(chat.id);
}

function readNames(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(NAMES_KEY) || '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveName(userId: string, name?: string) {
  try {
    localStorage.setItem(NAMES_KEY, JSON.stringify({ ...readNames(), [userId]: name }));
  } catch {
    // Then the list shows the ID
  }
}
