// @id re_mirokogram
// @name re:Mirokogram
// @version 1.0
// @author @ksoneq, по мотивам re:extera от @shikaatuxplugins и @bleizixPlugins
// @icon myadestes_1_amashiro_natsuki_plus_nacho_neko/30
// @description Удалённые сообщения со своей меткой, история правок, фильтры по шаблонам, теневой бан и отправка без звука.

const MAX_EDITED = 300;
const MAX_VERSIONS = 20;
const MAX_LISTED = 40;
const POSITIVE = -1;
const NEUTRAL = -3;

const get = (key, value) => tg.storage.get(key, value);
const set = (key, value) => tg.storage.set(key, value);

const formatDate = (seconds) => new Date(seconds * 1000).toLocaleString('ru', {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});

function applyRules() {
  const people = Object.entries(get('people', {}));
  const mark = String(get('mark', 'удалено')).trim();
  return tg.setRules({
    patterns: get('filtersOn', true) ? get('filters', []) : [],
    hiddenInGroups: people.filter(([, { inGroups }]) => inGroups).map(([id]) => id),
    hiddenDialogs: people.filter(([, { dialog }]) => dialog).map(([id]) => id),
    isSilent: get('silent', false),
    deletedMark: mark || 'удалено',
    isDeletedMarkRed: get('redMark', false),
    isDeletedOpaque: !get('translucent', true),
  });
}

async function setAndApply(key, value) {
  await set(key, value);
  await applyRules();
}

// История правок

tg.onEdit(async ({
  id, chatId, senderName, date, editDate, oldText, text,
}) => {
  if (!get('saveEdits', true) || !oldText || oldText === text) return;

  const edits = { ...get('edits', {}) };
  const key = `${chatId}_${id}`;
  const { versions = [], last } = edits[key] || {};
  // Изменённое сообщение встаёт в конец, поэтому первыми уходят самые старые
  delete edits[key];
  edits[key] = {
    name: senderName,
    versions: [...versions, { text: oldText, date: last || date }].slice(-MAX_VERSIONS),
    last: editDate,
  };
  Object.keys(edits).slice(0, -MAX_EDITED).forEach((oldKey) => delete edits[oldKey]);
  await set('edits', edits);
});

tg.menu('История правок', async ({ message }) => {
  const edit = get('edits', {})[`${message.chatId}_${message.id}`];
  if (!edit) {
    await tg.toast('Старого текста нет: его изменили, пока Mirokogram был закрыт');
    return;
  }
  const versions = [...edit.versions.map(({ text, date }) => `${formatDate(date)}\n${text}`), `Сейчас\n${message.text}`];
  const { button } = await tg.dialog({
    title: 'История правок',
    message: versions.join('\n\n'),
    negative: 'Закрыть',
    positive: 'Скопировать первый',
  });
  if (button === POSITIVE) await tg.copy(edit.versions[0].text);
}, { when: 'edited' });

// Удалённые сообщения

tg.menu('Удалённые в этом чате', async ({ chatId }) => {
  if (!chatId) return;
  const messages = await tg.deleted.list(chatId);
  if (!messages.length) {
    await tg.toast(await tg.deleted.isOn() ? 'Удалённых сообщений здесь пока нет'
      : 'Сначала включи «Сохранять удалённые» в настройках re:Mirokogram');
    return;
  }
  const list = messages.slice(-MAX_LISTED).map(({
    senderName, date, text, hasMedia,
  }) => `${senderName}, ${formatDate(date)}\n${[hasMedia && '[вложение]', text].filter(Boolean).join(' ')}`);
  const { button } = await tg.dialog({
    title: `Удалённые: ${messages.length}`,
    message: list.join('\n\n'),
    negative: 'Закрыть',
    neutral: 'Очистить',
  });
  if (button !== NEUTRAL) return;
  const answer = await tg.dialog({
    message: 'Стереть сохранённые удалённые сообщения этого чата? Вернуть их не получится.',
    negative: 'Отмена',
    positive: 'Стереть',
  });
  if (answer.button === POSITIVE) await tg.deleted.clear(chatId);
}, { place: 'chat' });

tg.onSend(({ replyTo }) => {
  if (!replyTo?.isDeleted || !get('quote', true)) return undefined;
  return { quote: `${replyTo.senderName}: ${replyTo.text || '[вложение]'}` };
});

// Теневой бан

async function editPerson(id, name) {
  const people = { ...get('people', {}) };
  const current = people[id] || { inGroups: true, dialog: false };
  const { button, values = {} } = await tg.dialog({
    title: name,
    message: 'Человек об этом не узнает. Скрывается только у тебя.',
    fields: [
      { kind: 'check', id: 1, label: 'Скрывать в группах', value: current.inGroups },
      { kind: 'check', id: 2, label: 'Скрывать диалог', value: current.dialog },
    ],
    neutral: people[id] ? 'Убрать' : undefined,
    negative: 'Отмена',
    positive: 'Готово',
  });
  if (button !== POSITIVE && button !== NEUTRAL) return;

  const inGroups = values[1] ?? current.inGroups;
  const dialog = values[2] ?? current.dialog;
  if (button === NEUTRAL || (!inGroups && !dialog)) delete people[id];
  else people[id] = { name, inGroups, dialog };
  await setAndApply('people', people);
}

tg.menu('Теневой бан', ({ message }) => editPerson(message.senderId, message.senderName), { when: 'incoming' });

const describePerson = ({ inGroups, dialog }) => (
  [inGroups && 'скрыт в группах', dialog && 'диалог скрыт'].filter(Boolean).join(', ')
);

// Фильтры

async function editFilter(index) {
  const filters = [...get('filters', [])];
  const isNew = index === undefined;
  const { button, values = {} } = await tg.dialog({
    title: isNew ? 'Новый фильтр' : 'Фильтр',
    message: 'Слово или регулярное выражение, большие и маленькие буквы не различаются.\nНапример: казино|ставк',
    fields: [{ kind: 'input', id: 1, value: isNew ? '' : filters[index], hint: 'Шаблон' }],
    neutral: isNew ? undefined : 'Удалить',
    negative: 'Отмена',
    positive: 'Сохранить',
  });
  if (button === NEUTRAL) {
    filters.splice(index, 1);
    await setAndApply('filters', filters);
    return;
  }
  const pattern = String(values[1] ?? (isNew ? '' : filters[index])).trim();
  if (button !== POSITIVE || !pattern) return;
  try {
    const regex = new RegExp(pattern, 'iu');
    if (regex.test('')) {
      await tg.toast('Такой шаблон подходит ко всему и скрыл бы все сообщения');
      return;
    }
  } catch (err) {
    await tg.toast('Ошибка в шаблоне');
    return;
  }
  if (isNew) filters.push(pattern);
  else filters[index] = pattern;
  await setAndApply('filters', filters);
}

// Настройки

const getMarkSettings = () => [
  { type: 'input', key: 'mark', text: 'Текст метки', default: 'удалено', onChange: applyRules },
  { type: 'switch', key: 'redMark', text: 'Красная метка', default: false, onChange: applyRules },
  { type: 'switch', key: 'translucent', text: 'Полупрозрачные удалённые', default: true, onChange: applyRules },
];

const getFilterSettings = () => [
  {
    type: 'switch', key: 'filtersOn', text: 'Включить фильтры', default: true, onChange: applyRules,
  },
  ...get('filters', []).map((pattern, index) => ({
    type: 'button', text: pattern, onClick: () => editFilter(index),
  })),
  { type: 'button', text: 'Добавить фильтр', accent: true, onClick: () => editFilter() },
  { type: 'note', text: 'Входящие сообщения, которые подходят под шаблон, пропадают из чата. Они есть, просто не видны.' },
];

const getPeopleSettings = () => {
  const people = Object.entries(get('people', {}));
  return [
    ...people.map(([id, person]) => ({
      type: 'button', text: person.name, subtext: describePerson(person), onClick: () => editPerson(id, person.name),
    })),
    { type: 'note', text: `${people.length ? '' : 'Список пуст. '}Чтобы добавить, зажми сообщение человека → «Теневой бан».` },
  ];
};

async function clearEdits() {
  const { button } = await tg.dialog({
    message: 'Стереть всю историю правок? Вернуть её не получится.', negative: 'Отмена', positive: 'Стереть',
  });
  if (button === POSITIVE) await set('edits', {});
}

tg.settings(async () => {
  const editCount = Object.keys(get('edits', {})).length;
  return [
    { type: 'header', text: 'Удалённые и правки' },
    {
      type: 'switch',
      text: 'Сохранять удалённые',
      subtext: 'Кроме исчезающих. Список: меню чата → «Удалённые в этом чате»',
      value: await tg.deleted.isOn(),
      onChange: (isOn) => tg.deleted.setOn(isOn),
    },
    { type: 'page', text: 'Метка удалённых', getItems: getMarkSettings },
    {
      type: 'switch',
      key: 'quote',
      text: 'Цитата в ответах на удалённые',
      subtext: 'Текст удалённого встанет над ответом свёрнутой цитатой',
      default: true,
    },
    {
      type: 'switch',
      key: 'saveEdits',
      text: 'Сохранять историю правок',
      subtext: 'Зажми изменённое сообщение → «История правок»',
      default: true,
    },
    editCount && {
      type: 'button', text: 'Стереть историю правок', subtext: `Сообщений: ${editCount}`, red: true, onClick: clearEdits,
    },
    { type: 'header', text: 'Скрывать' },
    { type: 'page', text: 'Фильтры', subtext: `Шаблонов: ${get('filters', []).length}`, getItems: getFilterSettings },
    {
      type: 'page', text: 'Теневой бан', subtext: `Людей: ${Object.keys(get('people', {})).length}`, getItems: getPeopleSettings,
    },
    { type: 'header', text: 'Отправка' },
    {
      type: 'switch', key: 'silent', text: 'Всегда без звука', subtext: 'Уведомление придёт тихо', default: false, onChange: applyRules,
    },
  ];
});

applyRules();
