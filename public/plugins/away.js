// @id away
// @name Автоответ «Не в сети»
// @version 1.0
// @author @ksoneq
// @description Отвечает в личках, пока включён: .away on, .away off, .away text Твой текст

const COOLDOWN_MS = 10 * 60 * 1000;
const lastReplies = {};

tg.command('away', 'автоответ: on / off / text …', (args) => {
  const [action, ...rest] = args.trim().split(/\s+/);
  if (action === 'on') {
    tg.storage.set('enabled', true);
    tg.toast('Автоответ включён');
  } else if (action === 'off') {
    tg.storage.set('enabled', false);
    tg.toast('Автоответ выключен');
  } else if (action === 'text' && rest.length) {
    tg.storage.set('text', rest.join(' '));
    tg.toast('Текст автоответа сохранён');
  } else {
    tg.toast(`Сейчас: ${tg.storage.get('enabled') ? 'включён' : 'выключен'}`);
  }
  return undefined;
});

tg.onMessage(async (msg) => {
  if (!tg.storage.get('enabled') || !msg.isPrivate || msg.isOutgoing) return;
  if (Date.now() / 1000 - msg.date > 120) return;

  const user = await tg.getUser(msg.senderId);
  if (!user || user.isBot) return;

  const now = Date.now();
  if (now - (lastReplies[msg.chatId] || 0) < COOLDOWN_MS) return;
  lastReplies[msg.chatId] = now;

  const text = tg.storage.get('text', 'Сейчас не в сети, отвечу позже 🙌');
  await tg.sendMessage(msg.chatId, text, { replyTo: msg.id });
});
