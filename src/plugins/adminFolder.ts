import { getActions, getGlobal } from '../global';

import { isChatAdmin } from '../global/helpers';
import { selectCurrentLimit } from '../global/selectors/limits';
import { isUserId } from '../util/entities/ids';
import { askInDialog } from './pluginHost';

export async function createAdminFolder() {
  const global = getGlobal();
  const limit = selectCurrentLimit(global, 'dialogFiltersChats');
  const chatIds = Object.values(global.chats.byId)
    .filter((chat) => !isUserId(chat.id) && !chat.isNotJoined && !chat.isForbidden && isChatAdmin(chat))
    .map(({ id }) => id)
    .slice(0, limit);

  if (!chatIds.length) {
    getActions().showNotification({ message: 'Не нашёл чатов, где ты админ. Пролистай список чатов и повтори' });
    return;
  }

  const question = `Создать в Telegram папку «Админ»? Чатов в ней: ${chatIds.length}. `
    + 'Папка появится на всех устройствах, новые чаты сами в неё не попадут.';
  if (!await askInDialog(question, 'Создать')) return;
  getActions().addChatFolder({
    folder: { id: 0, title: { text: 'Админ' }, includedChatIds: chatIds, excludedChatIds: [], pinnedChatIds: [] },
  });
}
