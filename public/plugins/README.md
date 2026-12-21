# Плагины Mirokogram: как писать

Плагин — это один `.js`-файл. В начале файла идут строки с описанием, дальше код. В коде доступен объект `tg`.

```js
// @id my_plugin
// @name Мой плагин
// @version 1.0
// @author @ksoneq
// @description Что делает плагин

tg.command('hi', 'поздороваться', (args) => `Привет, ${args || 'мир'}!`);
```

`@id` — уникальное имя латиницей. Если поставить плагин с тем же `@id`, он обновится, а его сохранённые настройки останутся.

## Команды через точку

```js
tg.command('имя', 'описание', async (args, ctx) => { ... });
```

Срабатывает, когда ты отправляешь `.имя текст`. В `args` попадает всё после имени команды, а `ctx` содержит `{ chatId, text, args, reply(text) }`.

- Если обработчик вернул строку, вместо команды отправится она.
- Если вернул что-то другое, ничего не отправится и команда просто «съестся».

## Исходящие сообщения

```js
tg.onSend(async ({ chatId, text }) => {
  return text.toUpperCase(); // вернуть строку — заменить текст
  // return false;           — отменить отправку
  // return undefined;       — отправить как есть
});
```

## Входящие сообщения

```js
tg.onMessage(async (msg) => {
  // msg: { id, chatId, senderId, senderName, chatTitle, isPrivate,
  //        isOutgoing, date, text, hasMedia }
});
```

Сюда приходят и твои сообщения с других устройств, у них `isOutgoing: true`. Обработчик работает только пока сайт открыт. После долгого перерыва могут прилететь старые сообщения, поэтому проверяй `msg.date` (в секундах).

## Действия

| Метод | Что делает |
| --- | --- |
| `tg.sendMessage(chatId, text, { replyTo })` | Отправить сообщение (`replyTo` — id сообщения для ответа) |
| `tg.toast(text)` | Показать всплывающее уведомление |
| `tg.getMe()` | Твой профиль: `{ id, name, username, ... }` |
| `tg.getUser(id)` / `tg.getChat(id)` | Информация о пользователе или чате |
| `tg.getHistory(chatId, limit)` | Последние загруженные сообщения чата (до 100) |
| `tg.storage.get(key, def)` / `set(key, value)` / `remove(key)` / `all()` | Настройки плагина, сохраняются между запусками |
| `tg.onUnload(fn)` | Вызывается, когда плагин выключают или удаляют |
| `console.log(...)` | Пишет в «Логи» плагина в настройках |

Все методы, кроме `storage.get` и `storage.all`, асинхронные и возвращают Promise.

`fetch` работает с любыми `https://` адресами, если сервер разрешает CORS. Через него можно подключать, например, API нейросетей.

## Ограничения

- Плагины работают в изолированной песочнице: у них нет доступа к странице, сессии и ключам аккаунта.
- Python-плагины exteraGram не поддерживаются, но их логику обычно легко переписать на JS.
- Когда сайт закрыт или свёрнут, плагины не работают.

## Плагины exteraGram (.plugin)

Python-плагины от exteraGram ставятся так же, как JS: из файла, по ссылке или вставкой кода. Они запускаются в Python прямо в браузере (Pyodide) через «переходник», который повторяет SDK exteraGram.

**Работает:**

- `on_plugin_load` / `on_plugin_unload`, `create_settings` (Header, Switch, Input, Selector, Text, Divider, EditText, вложенные страницы), `get_setting` / `set_setting`;
- `add_on_send_message_hook` и `on_send_message_hook`: изменение и отмена исходящих (`HookStrategy.MODIFY`, `CANCEL`, `MODIFY_FINAL`), а также хук запроса `TL_messages_sendMessage`;
- хуки входящих: `TL_updateNewMessage`, `TL_updateNewChannelMessage`, `TL_updateShortMessage`, `TL_updateShortChatMessage`, `TL_updates`;
- `send_message`, `send_text` (в том числе `parse_mode="markdown"` и `"html"`), `edit_message`, `send_request` для `TL_messages_getHistory`;
- `get_messages_controller().getUser()/getChat()/getInputPeer()`, `get_user_config().getClientUserId()`;
- `BulletinHelper`, `AlertDialogBuilder`, `run_on_queue`, `run_on_ui_thread`, `threading.Thread`, `copy_to_clipboard`;
- пункты меню `add_menu_item`: `MESSAGE_CONTEXT_MENU` появляется в меню сообщения, остальные — кнопками на странице плагина;
- `requests` и `urllib` для запросов в интернет (сервер должен разрешать CORS).

**Не работает** (на сайте этого просто нет): перехват Java-методов (`hook_method`, `hook_utils`), андроидные View и экраны, файлы и медиа, остальные TL-запросы. Такие вызовы не роняют плагин, а пишут предупреждение в его логи.

Поддержка плагинов в формате exteraGram основана на SDK [exteraGram](https://github.com/exteraSquad/exteraGram) (GPL-3.0).
