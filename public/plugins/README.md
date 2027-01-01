# Как писать плагины для Mirokogram

Плагин для Mirokogram — это один файл `.js` на **JavaScript**. Не на Java: Java и Android-код на айфоне не запустятся.

Компьютер не нужен: код можно написать и установить прямо с телефона. Если пишешь с нейросетью, дай ей этот файл целиком и опиши, что должен делать плагин.

**Содержание:** [Первый плагин](#первый-плагин) · [Шапка файла](#шапка-файла) · [Команды](#команды) · [Сообщения](#сообщения) · [Меню](#пункты-меню) · [Настройки](#экран-настроек) · [Окна](#окна) · [Память](#память) · [Интернет](#интернет) · [Скрытие и метки](#скрытие-и-метки) · [Настройки Mirokogram](#настройки-mirokogram) · [Статус](#в-сети-и-невидимка) · [Надписи](#надписи) · [Все методы](#все-методы) · [Большой пример](#большой-пример) · [Ошибки](#если-не-работает) · [Как выложить](#как-выложить) · [Чего нельзя](#чего-плагин-не-может) · [Плагины exteraGram](#плагины-exteragram-plugin)

## Первый плагин

```js
// @id hello
// @name Привет
// @version 1.0
// @author @твой_ник
// @description Команда .hi здоровается

tg.command('hi', 'поздороваться', (args) => `Привет, ${args || 'мир'}!`);
```

Как запустить:

1. Открой «Настройки Mirokogram» → «Плагины» → «Другие способы».
2. Вставь код и нажми «Установить код».
3. Напиши в любой чат `.hi Самир`. Вместо команды отправится «Привет, Самир!».

Чтобы изменить плагин, вставь новый код с тем же `@id`: он заменит старый, а сохранённые данные останутся.

## Шапка файла

Строки в начале файла, каждая начинается с `// @`.

| Строка | Зачем | Нужна |
| --- | --- | --- |
| `@id` | Уникальное имя: латинские буквы, цифры, `_` и `-`. После публикации не меняй, иначе плагин поставится вторым, а не обновится | да |
| `@name` | Название в списке | да |
| `@version` | Версия цифрами, например `1.2.0`. По ней видно, что плагин можно обновить | желательно |
| `@author` | Ник с `@` станет ссылкой в окне установки | желательно |
| `@description` | Что делает, одной строкой | желательно |
| `@icon` | Стикер вместо значка: `имя_стикерпака/номер`, номера с нуля | нет |

Дальше идёт обычный код. Всё, что умеет Mirokogram, лежит в объекте `tg`.

- Код выполняется один раз, когда плагин включают или открывают Mirokogram.
- `await` пиши только внутри `async`-функций. `import` и `export` в начале файла не работают.
- `chatId`, `senderId` и `userId` — это строки, а `id` сообщения — число. У групп и каналов `chatId` начинается с минуса.
- Время в `date` и `editDate` — секунды. Для `new Date()` умножай на 1000.

## Команды

```js
tg.command('имя', 'описание для подсказки', async (args, ctx) => {
  return 'Текст, который отправится вместо команды';
});
```

Срабатывает, когда ты сам отправляешь `.имя что-то ещё`. Большие и маленькие буквы не различаются. Команда сама появляется в подсказках над полем ввода.

- `args` — всё, что написано после имени.
- `ctx.chatId` — чат, `ctx.text` — сообщение целиком, `ctx.reply(text)` — отправить в этот чат ещё одно сообщение.
- Вернул строку: она отправится вместо команды.
- Ничего не вернул: в чат ничего не уйдёт.

```js
tg.command('coin', 'подбросить монетку', () => (Math.random() < 0.5 ? '🪙 Орёл' : '🪙 Решка'));

tg.command('len', 'посчитать символы, видно только тебе', (args) => {
  tg.toast(`Символов: ${args.length}`);
});
```

## Сообщения

### Перед отправкой

```js
tg.onSend(({ chatId, text, replyTo }) => {
  if (text.includes('пароль')) {
    tg.toast('Не отправил: похоже на пароль');
    return false;
  }
  return text.replace('спс', 'спасибо');
});
```

| Что вернуть | Что будет |
| --- | --- |
| строку | отправится она |
| `false` | сообщение не отправится |
| `{ text, quote }` | `quote` встанет над текстом свёрнутой цитатой вместо обычного ответа |
| ничего | отправится как есть |

- `replyTo` — сообщение, на которое ты отвечаешь, или `undefined`.
- Срабатывает только на сообщения с текстом. Стикеры и голосовые сюда не попадают.
- На ответ есть 20 секунд, потом сообщение уйдёт как есть.

### Новые сообщения

```js
tg.onMessage(async (msg) => {
  if (msg.isOutgoing || !msg.isPrivate) return;
  if (Date.now() / 1000 - msg.date > 60) return; // старое, пришло после перерыва
  if (msg.text.toLowerCase() === 'ты тут?') {
    await tg.sendMessage(msg.chatId, 'Тут', { replyTo: msg.id });
  }
});
```

Проверяй `isOutgoing`, иначе плагин может отвечать сам себе. Проверяй и `date`: после перерыва приходят старые сообщения.

### Изменённые сообщения

```js
tg.onEdit(({ senderName, oldText, text }) => {
  console.log(`${senderName}: было «${oldText}», стало «${text}»`);
});
```

### Что есть в сообщении

| Поле | Что это |
| --- | --- |
| `id`, `chatId` | Номер сообщения и чат |
| `senderId`, `senderName` | Кто написал |
| `chatTitle` | Название группы или канала |
| `text` | Текст или пустая строка |
| `date` | Когда написано, в секундах |
| `isOutgoing` | `true`, если писал ты |
| `isPrivate` | `true` в личных чатах |
| `hasMedia` | Есть фото, видео, файл, голосовое и так далее |
| `replyToId` | На какое сообщение это ответ |
| `isDeleted` | Удалённое, сохранено на устройстве |
| `oldText`, `editDate` | Только в `onEdit` |

## Пункты меню

```js
// В меню любого сообщения
tg.menu('Посчитать слова', async ({ chatId, message }) => {
  const count = message.text.split(/\s+/).filter(Boolean).length;
  await tg.toast(`Слов: ${count}`);
});

// В меню чата, три точки сверху
tg.menu('Кто это', async ({ chatId }) => {
  const chat = await tg.getChat(chatId);
  await tg.toast(`${chat.title}: ${chat.type}`);
}, { place: 'chat' });
```

Третий параметр не обязателен:

| Параметр | Где появится пункт |
| --- | --- |
| без него | у всех сообщений |
| `{ when: 'incoming' }` | только у сообщений других людей |
| `{ when: 'edited' }` | только у изменённых сообщений |
| `{ place: 'chat' }` | в меню чата, `message` там нет |

## Экран настроек

```js
tg.settings(() => [
  { type: 'header', text: 'Основное' },
  { type: 'switch', key: 'isOn', text: 'Включить', subtext: 'Пояснение', default: true },
  { type: 'select', key: 'mode', text: 'Режим', items: ['Тихий', 'Громкий'], default: 0 },
  { type: 'input', key: 'word', text: 'Слово', default: '' },
  { type: 'button', text: 'Сбросить', red: true, onClick: () => tg.storage.remove('word') },
  { type: 'page', text: 'Ещё настройки', getItems: () => [{ type: 'note', text: 'Мелкий текст' }] },
]);
```

В списке плагинов у твоего появится строка «Настройки». Значения с `key` сохраняются сами, читай их через `tg.storage.get('isOn', true)`.

| Тип | Что это | Свои поля |
| --- | --- | --- |
| `header` | Заголовок | |
| `note` | Мелкий текст | |
| `switch` | Переключатель, `true` или `false` | `key`, `default` |
| `select` | Выбор из списка, сохраняется номер с нуля | `key`, `items`, `default` |
| `input` | Поле ввода, сохраняется, когда из него выйти | `key`, `default`, `multiline: true` |
| `button` | Строка, на которую нажимают | `onClick`, `red`, `accent` |
| `page` | Вложенная страница | `getItems` |

- У всех есть `text` и `subtext`.
- `onChange: (value) => { ... }` сработает после изменения `switch`, `select` или `input`.
- `value` вместо `key` показывает значение, которое ты хранишь сам.
- После каждого нажатия список строится заново, поэтому пиши функцию, а не готовый массив. Она может быть `async`.

## Окна

```js
tg.command('ask', 'пример окна', async () => {
  const { button, item, values = {} } = await tg.dialog({
    title: 'Новая заметка',
    message: 'Напиши текст',
    fields: [
      { kind: 'input', id: 1, value: '', hint: 'Текст' },
      { kind: 'check', id: 2, label: 'Важная', value: false },
    ],
    positive: 'Сохранить',
    negative: 'Отмена',
  });
  if (button !== -1) return;
  tg.toast(`${values[2] ? '❗️ ' : ''}${values[1] || 'пусто'}`);
});
```

- `button`: `-1` — `positive`, `-2` — `negative`, `-3` — `neutral`. Если окно закрыли, нажав мимо, `button` будет `undefined`.
- В `values` попадают только поля, которые человек изменил. Для остальных бери своё начальное значение.
- `items: ['Первый', 'Второй']` покажет список. Номер выбранного придёт в `item`, `selectedItem` отметит текущий.
- Виды полей: `input`, `check`, `text` (просто текст) и `button` (закрывает окно, его `id` придёт в `field`).

Для короткого сообщения хватит `tg.toast('Готово')`.

## Память

```js
const count = tg.storage.get('count', 0); // второе значение вернётся, если ещё ничего не сохранено
tg.storage.set('count', count + 1);
tg.storage.remove('count');
const everything = tg.storage.all();
```

Хранить можно числа, строки, `true`/`false`, массивы и объекты. Данные остаются на устройстве и переживают обновление плагина, а при удалении стираются. Место общее на все плагины и небольшое, поэтому длинные списки обрезай.

Если меняешь массив или объект, сохрани его заново через `set`.

## Интернет

```js
// @id rates
// @name Курс доллара
// @version 1.0
// @description .usd 100 переводит доллары в рубли

tg.command('usd', 'доллары в рубли', async (args) => {
  const amount = Number(args.replace(',', '.')) || 1;
  const response = await fetch('https://open.er-api.com/v6/latest/USD');
  if (!response.ok) throw new Error(`Сервис ответил ${response.status}`);
  const { rates } = await response.json();
  return `${amount} $ = ${(amount * rates.RUB).toFixed(2)} ₽`;
});
```

- Работают только адреса `https://`, и сервер должен разрешать запросы с других сайтов (CORS). Если в логах `Failed to fetch` или `Load failed`, чаще всего дело в этом.
- Не вписывай свои API-ключи в код: файл увидят все. Сделай для ключа поле `input` в настройках, пусть каждый вставит свой.
- Если отправляешь куда-то чужие сообщения, напиши об этом в `@description`.

## Скрытие и метки

```js
tg.setRules({
  patterns: ['казино|ставк'],  // скрыть входящие по регулярному выражению
  hiddenInGroups: ['12345'],   // скрыть людей в группах, это их senderId
  hiddenDialogs: ['12345'],    // убрать диалоги из списка чатов
  isSilent: true,              // отправлять всё без звука
  deletedMark: '🗑',           // текст метки удалённых, до 24 символов
  isDeletedMarkRed: true,
  isDeletedOpaque: true,       // не делать удалённые бледными
});
```

Указывай только то, что нужно. Каждый вызов заменяет прежние правила целиком, поэтому передавай сразу все и вызывай `setRules` при каждом запуске. Когда плагин выключают, всё скрытое возвращается.

## Оформление: темы и иконки

```js
tg.setLook({
  // Для светлой и тёмной темы сразу
  colors: { accent: '#ff6fa8', ownBubble: '#ff6fa8', ownBubbleText: '#fff' },
  // Только для одной из них
  darkColors: { background: '#1c1318', bubble: '#2b1d24' },
  lightColors: { background: '#fff7fa' },
  // Имя иконки и её код SVG
  icons: {
    'settings-filled': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg>',
  },
  // Всё остальное обычным CSS
  css: '.Chat .Avatar { border-radius: 30%; }',
});
```

Указывай только то, что нужно. Каждый вызов заменяет прежнее оформление плагина целиком, а `tg.setLook({})` снимает его. Вызывай `setLook` при каждом запуске.

**Цвета:** `accent` — кнопки и ссылки, `background` и `secondaryBackground` — фоны, `text` и `secondaryText` — текст, `bubble` и `bubbleText` — чужие сообщения, `ownBubble` и `ownBubbleText` — свои.

**Иконки:** имя — это название файла из папки [font-icons](https://github.com/denandr2010-design/mirokogram/tree/master/src/assets/font-icons) без `.svg`. Для иконки из вложенной папки добавь имя папки: `folder-tabs-chats`. Цвет берётся из темы, поэтому рисунок одноцветный. Нужен `viewBox`, до 8000 символов. Так можно сделать целый набор: до 450 иконок и 400 тысяч символов на все плагины вместе.

**CSS:** до 100 тысяч символов. Имена классов смотри в браузере на компьютере: правая кнопка → «Просмотреть код». Свои картинки и шрифты вставляй как `data:`. Ссылки на другие сайты, `@import` и `image-set` запрещены, иначе через стили можно было бы подсматривать за страницей. Классы могут смениться с обновлением Mirokogram, а `colors` и `icons` продолжат работать.

Когда плагин меняет вид в первый раз, Mirokogram спрашивает «Оставить это оформление?». Без ответа всё возвращается через 20 секунд, а плагин выключается: так нельзя застрять в сломанной теме. Настройки самого человека, например цвет акцента, важнее оформления плагина.

Готовый пример с выбором оттенка — [sakura.js](sakura.js).

Так можно переделать весь вид: CSS действует на любую часть Mirokogram, а цвета, иконки и надписи меняются отдельно.

## Настройки Mirokogram

```js
await tg.features.set({
  hideStories: true,        // переключатель: true или false
  avatarRadius: 20,         // ползунок: число
  weather: 'snow',          // список: одно из значений
  pillOrder: 'chats,music,settings',  // порядок вкладок
});
const now = await tg.features.all();  // все настройки и их значения
```

Так меняется всё из «Настроек Mirokogram»: погода, шрифты, стекло, вкладки, меню, баннеры, профиль. Чтобы узнать названия и значения, выведи `tg.features.all()` в логи или посмотри список в [features.ts](https://github.com/denandr2010-design/mirokogram/blob/master/src/plugins/features.ts).

Когда плагин выключают, прежние значения возвращаются. Если человек сам поменял настройку после плагина, останется его выбор. Закрыты настройки ИИ, «Свой CSS» (для него есть `setLook`) и «Открывать ссылки без вопроса».

## В сети и невидимка

```js
tg.setPresence({
  status: 'offline',    // 'online' - всегда в сети, 'offline' - не в сети, без status - как обычно
  noRead: true,         // не отмечать сообщения прочитанными
  noTyping: true,       // не показывать «печатает»
  noStoryViews: true,   // не отмечать истории просмотренными
});
```

Каждый вызов заменяет прежний целиком, `tg.setPresence({})` возвращает всё как было. `online` работает, пока Mirokogram открыт. После отправки сообщения Telegram сам ненадолго показывает «в сети», до 30 секунд: убрать это нельзя. С `noRead` чаты остаются непрочитанными и у тебя.

Готовый пример: [ghost.js](ghost.js).

Статус другого человека есть в `tg.getUser(id)`: `isOnline` и `lastSeen`, это время в секундах. Если он его скрыл, `lastSeen` не будет.

## Надписи

```js
tg.setTexts({ Online: 'тут', LastSeenJustNow: 'только что ушёл', OnlineCount: '{count} тут' });
```

Имена надписей лежат в [fallback.strings](https://github.com/denandr2010-design/mirokogram/blob/master/src/assets/localization/fallback.strings), окончания `_one` и `_other` не нужны. Слова в скобках, например `{count}`, заменяются сами. До 1000 надписей, каждая до 500 символов. Русские надписи самого Mirokogram, например «Чаты» над списком, так не меняются.

## Все методы

| Метод | Что делает |
| --- | --- |
| `tg.command(имя, описание, fn)` | Команда через точку |
| `tg.onSend(fn)` | Перед отправкой |
| `tg.onMessage(fn)` | Новое сообщение |
| `tg.onEdit(fn)` | Сообщение изменили |
| `tg.menu(текст, fn, параметры)` | Пункт меню |
| `tg.settings(fn)` | Экран настроек |
| `tg.onUnload(fn)` | Плагин выключают, обновляют или удаляют |
| `tg.sendMessage(chatId, text, { replyTo, silent, html })` | Отправить. `silent: true` — без звука, `html: '<b>текст</b>'` — с оформлением |
| `tg.toast(text)` | Короткое уведомление |
| `tg.dialog({ ... })` | Окно с вопросом |
| `tg.copy(text)` | Скопировать |
| `tg.openChat(chatId)` | Открыть чат |
| `tg.getMe()` | Ты: `{ id, name, firstName, lastName, username, isBot }` |
| `tg.getUser(id)` | Другой человек, те же поля и ещё `isOnline`, `lastSeen` |
| `tg.getChat(id)` | `{ id, title, type, username, isPrivate }`, `type`: `private`, `basic`, `supergroup` или `channel` |
| `tg.getHistory(chatId, limit)` | Последние сообщения чата, которые уже загружены, до 100 |
| `tg.storage.get / set / remove / all` | Память плагина |
| `tg.setRules({ ... })` | Скрытие и метки |
| `tg.setLook({ ... })` | Цвета, иконки и CSS |
| `tg.features.all()` / `set({ ... })` | Настройки Mirokogram |
| `tg.setPresence({ ... })` | «В сети», прочтение, «печатает», просмотр историй |
| `tg.setTexts({ ... })` | Надписи |
| `tg.deleted.isOn()` / `setOn(true)` | Сохраняются ли удалённые сообщения |
| `tg.deleted.list(chatId)` / `clear(chatId)` | Удалённые в чате и их очистка |
| `console.log(...)` | Запись в «Логи» плагина |

- `tg.storage.get` и `tg.storage.all` отвечают сразу. Методам, которые что-то возвращают или отправляют, нужен `await`.
- `getUser` и `getChat` знают только тех, кого Mirokogram уже загрузил. Для остальных вернётся `undefined`.
- `setTimeout`, `setInterval` и `fetch` работают как обычно. Таймеры останавливай в `tg.onUnload`, сами они не остановятся.

## Большой пример

Плагин «Заметки»: команда, пункт в меню сообщения, пункт в меню чата, настройки и окна.

```js
// @id notes
// @name Заметки
// @version 1.0
// @author @твой_ник
// @description Сохраняет сообщения в заметки. Команда .note, пункты в меню сообщения и чата

const MAX_NOTES = 200;

const getNotes = () => tg.storage.get('notes', []);

async function addNote(author, text) {
  if (!text) {
    await tg.toast('Здесь нет текста');
    return;
  }
  const note = { author, text, date: Date.now() };
  await tg.storage.set('notes', [note, ...getNotes()].slice(0, MAX_NOTES));
  if (tg.storage.get('withToast', true)) await tg.toast('Сохранено в заметки');
}

async function removeNote(date) {
  await tg.storage.set('notes', getNotes().filter((note) => note.date !== date));
}

async function openNote(note) {
  const { button } = await tg.dialog({
    title: note.author,
    message: note.text,
    positive: 'Скопировать',
    negative: 'Закрыть',
    neutral: 'Удалить',
  });
  if (button === -1) await tg.copy(note.text);
  if (button === -3) await removeNote(note.date);
}

tg.command('note', 'сохранить заметку', (args) => addNote('Я', args));

tg.menu('В заметки', ({ message }) => addNote(message.senderName, message.text));

tg.menu('Мои заметки', async () => {
  const notes = getNotes();
  if (!notes.length) {
    await tg.toast('Заметок пока нет');
    return;
  }
  const { item } = await tg.dialog({
    title: `Заметки: ${notes.length}`,
    items: notes.map(({ author, text }) => `${author}: ${text.slice(0, 60)}`),
    negative: 'Закрыть',
  });
  if (item !== undefined) await openNote(notes[item]);
}, { place: 'chat' });

tg.settings(() => {
  const notes = getNotes();
  return [
    { type: 'switch', key: 'withToast', text: 'Показывать «Сохранено»', default: true },
    { type: 'header', text: `Заметки: ${notes.length}` },
    ...notes.map((note) => ({
      type: 'button', text: note.text.slice(0, 80), subtext: note.author, onClick: () => openNote(note),
    })),
    !notes.length && { type: 'note', text: 'Зажми сообщение и выбери «В заметки»' },
  ];
});
```

## Если не работает

Открой «Плагины» → «Логи» у своего плагина. Туда попадают ошибки и всё, что ты вывел через `console.log`.

| Что видно | Почему |
| --- | --- |
| «В начале плагина нужна строка // @name» | Нет шапки или в ней опечатка |
| `Unexpected token` | Ошибка в коде: лишняя или забытая скобка, кавычка, запятая |
| `await is only valid in async functions` | Перед функцией нет `async` |
| `Failed to fetch`, `Load failed` | Сервер не разрешает запросы с сайтов (CORS), или адрес не `https://` |
| Команда ушла в чат как текст | Плагин выключен или не запустился, смотри логи |
| «Плагины не ответили вовремя» | `onSend` или команда думали дольше 20 секунд |

В логах хранятся последние 50 записей.

## Как выложить

1. Сохрани код в файл с расширением `.js`, например `notes.js`.
2. Отправь его файлом в канал или чат.
3. Люди нажмут на файл в Mirokogram, и откроется окно «Установить».

Чтобы выпустить обновление, увеличь `@version`, оставь тот же `@id` и отправь новый файл. У тех, у кого плагин уже стоит, в окне будет «Обновить».

Ещё можно дать прямую ссылку на файл, например с raw.githubusercontent.com: её вставляют в «Установить по ссылке». У таких плагинов в настройках есть кнопка «Обновить».

Перед публикацией проверь:

- плагин работает после полного закрытия и нового запуска Mirokogram;
- он не отвечает на свои и на старые сообщения;
- в коде нет твоих ключей и паролей;
- в описании сказано, если плагин что-то отправляет в интернет.

Не рассылай сообщения подряд многим людям: за спам Telegram ограничивает аккаунт.

## Чего плагин не может

Каждый JS-плагин работает в своей песочнице, чтобы чужой код не мог украсть аккаунт или залезть в соседний плагин. Python-плагины отделены от аккаунта так же, но между собой делят одну песочницу.

- Не видит страницу: `document` и кнопки Mirokogram ему недоступны. Вид меняется через `tg.setLook`, `tg.features` и `tg.setTexts`.
- Не видит сессию, пароли, оплату и чат с кодами входа.
- Не получает сами фото, видео и файлы, только знает, что они есть (`hasMedia`).
- Не может добавить свою вкладку, экран или кнопку у поля ввода.
- Не работают `localStorage`, `alert`, `confirm` и `prompt`. Вместо них `tg.storage`, `tg.toast` и `tg.dialog`.
- Не работает, пока Mirokogram закрыт или свёрнут.

При этом плагин может читать переписку и писать от имени того, кто его поставил. Ставь только те, которым доверяешь.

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

- свои окна из Android-виджетов: `AlertDialogBuilder.set_view`, `BottomSheet`, `Dialog` и экраны на `BaseFragment` (`createView`). Внутри — `LinearLayout`, `FrameLayout`, `ScrollView`, `TextView`, `EditText`, `Button`, `ImageView`, `CheckBox`, `Switch`, `SeekBar`, `ProgressBar`, строки `TextCell`, `TextCheckCell`, `HeaderCell`, а ещё `LayoutHelper`, `GradientDrawable`, `Theme.getColor` и `Spannable`. Нажатия, ввод и изменения работают вживую;
- `WebView` с `loadDataWithBaseURL`, `loadUrl`, `evaluateJavascript` (без ответа) и `addJavascriptInterface` (без возврата значений);
- файлы плагина до 256 КБ каждый и 2 МБ на всех сохраняются между запусками.

**Не работает** (на сайте этого просто нет): перехват Java-методов (`hook_method`), изменение экранов самого Telegram, рисование на `Canvas`, списки `RecyclerView`, анимации виджетов, картинки `Bitmap`. Такие вызовы не роняют плагин, а перехваты пишут предупреждение в его логи.

Возможности самого Mirokogram есть и в Python: `import mirokogram`, затем `set_features(hideStories=True)`, `get_features(callback)`, `set_presence(status="offline", no_read=True)`, `set_texts({...})` и `set_look(css="...")`.

**Закрыто специально:** вход, пароли, сессии, оплата, удаление каналов и чат с кодами входа. Но плагин может читать переписку и писать от твоего имени, поэтому ставь только те, которым доверяешь.

Поддержка плагинов в формате exteraGram основана на SDK [exteraGram](https://github.com/exteraSquad/exteraGram) (GPL-3.0).
