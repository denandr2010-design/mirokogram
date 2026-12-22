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

Можно вернуть и объект: `{ text, quote }`. Текст из `quote` встанет над сообщением свёрнутой цитатой вместо обычного ответа. На какое сообщение отвечают, видно в `replyTo` (там же `isDeleted`).

## Правки

```js
tg.onEdit(({ chatId, id, senderName, oldText, text, editDate }) => { ... });
```

## Пункты меню

```js
tg.menu('Перевести', async ({ chatId, message }) => { ... });
```

По умолчанию пункт появляется в меню сообщения. Третьим параметром можно передать `{ place: 'chat' }` (меню чата), `{ when: 'edited' }` (только у изменённых) или `{ when: 'incoming' }` (только у сообщений людей).

## Экран настроек

```js
tg.settings(() => [
  { type: 'header', text: 'Основное' },
  { type: 'switch', key: 'isOn', text: 'Включить', default: true, onChange: (value) => { ... } },
  { type: 'select', key: 'mode', text: 'Режим', items: ['Тихий', 'Громкий'], default: 0 },
  { type: 'input', key: 'word', text: 'Слово', subtext: 'Пояснение' },
  { type: 'button', text: 'Сбросить', red: true, onClick: async () => { ... } },
  { type: 'page', text: 'Ещё', getItems: () => [ ... ] },
  { type: 'note', text: 'Мелкий текст' },
]);
```

Значения с `key` сами попадают в `tg.storage`.

## Окна

```js
const { button, item, values } = await tg.dialog({
  title: 'Заголовок', message: 'Текст', positive: 'Да', negative: 'Нет', neutral: 'Ещё',
  items: ['Первый', 'Второй'],
  fields: [{ kind: 'input', id: 1, value: '' }, { kind: 'check', id: 2, label: 'Галочка', value: true }],
});
// button: -1 — positive, -2 — negative, -3 — neutral
```

## Скрытие и метки

```js
tg.setRules({
  patterns: ['казино|ставк'],     // скрыть входящие по регулярному выражению
  hiddenInGroups: ['12345'],      // скрыть людей в группах
  hiddenDialogs: ['12345'],       // убрать диалоги из списка чатов
  isSilent: true,                 // отправлять без звука
  deletedMark: '🗑', isDeletedMarkRed: true, isDeletedOpaque: true, // метка удалённых
});
```

Каждый вызов заменяет прежние правила плагина. Когда плагин выключают, всё снова видно.

## Действия

| Метод | Что делает |
| --- | --- |
| `tg.sendMessage(chatId, text, { replyTo })` | Отправить сообщение (`replyTo` — id сообщения для ответа) |
| `tg.deleted.isOn()` / `setOn(bool)` / `list(chatId)` / `clear(chatId)` | Сохранённые удалённые сообщения |
| `tg.openChat(chatId)` / `tg.copy(text)` | Открыть чат / скопировать текст |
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
- Когда сайт закрыт или свёрнут, плагины не работают.

## Плагины exteraGram (.plugin)

Python-плагины от exteraGram ставятся так же, как JS: из файла, по ссылке или вставкой кода. Они запускаются в Python прямо в браузере (Pyodide) через «переходник», который повторяет SDK exteraGram.

**Работает:**

- `on_plugin_load` / `on_plugin_unload`, `create_settings` (Header, Switch, Input, Selector, Text, Divider, EditText, вложенные страницы), `get_setting` / `set_setting`;
- `add_on_send_message_hook` и `on_send_message_hook`: изменение и отмена исходящих (`HookStrategy.MODIFY`, `CANCEL`, `MODIFY_FINAL`), а также хук запроса `TL_messages_sendMessage`;
- хуки входящих: `TL_updateNewMessage`, `TL_updateNewChannelMessage`, `TL_updateShortMessage`, `TL_updateShortChatMessage`, `TL_updates`;
- `send_message`, `send_text` (в том числе `parse_mode="markdown"` и `"html"`), `edit_message`, `send_photo`, `send_document`, `send_video`, `send_audio`;
- `send_request`: запросы к Telegram из разделов `messages`, `channels`, `users`, `contacts`, `stories`, `photos`, `folders`, `stats` и часть `account` и `help`;
- `get_messages_controller()` (пользователи, чаты, диалоги и прочитанность), `get_user_config()`, `NotificationCenter` с событиями `didReceiveNewMessages`, `messagesDeleted`, `replaceMessagesObjects`, `FileLoader`, `MediaDataController`, открытый чат через `get_last_fragment()`;
- `threading` (потоки, `Lock`, `Event`, `Timer`, `ThreadPoolExecutor`) и `time.sleep`: нужны iOS 27 или свежий Chrome;
- `BulletinHelper`, `AlertDialogBuilder` и `AlertDialog.Builder` с текстом, полями ввода и галочками, `run_on_queue`, `run_on_ui_thread`, `copy_to_clipboard`, `file_utils`;
- пункты меню `add_menu_item`: `MESSAGE_CONTEXT_MENU` появляется в меню сообщения, остальные — кнопками на странице плагина;
- `requests` и `urllib` для запросов в интернет, в том числе отправка файлов (сервер должен разрешать CORS);
- подсказки команд над полем ввода: команды берутся у плагина «Подсказки команд», из `builtins.EXTERA_COMMAND_HINTS` и у JS-плагинов.

**Не работает** (на сайте этого просто нет): перехват Java-методов (`hook_method`), свои андроидные экраны и окна поверх чата. Такие вызовы не роняют плагин, а пишут предупреждение в его логи.

**Закрыто специально:** вход, пароли, сессии, оплата, удаление каналов и чат с кодами входа. Но плагин может читать переписку и писать от твоего имени, поэтому ставь только те, которым доверяешь.

Поддержка плагинов в формате exteraGram основана на SDK [exteraGram](https://github.com/exteraSquad/exteraGram) (GPL-3.0).
