import type { IconName } from '../types/icons';

// What can be put in one's own order. The order is kept as a list of keys in the settings of the mod

export type LayoutItem = {
  id: string;
  icon: IconName;
  title: string;
  /** Icons of the menu items this one stands for */
  icons?: IconName[];
  hiddenBy?: string;
  shownBy?: string;
};

export type LayoutKey = 'tabOrder' | 'pillOrder' | 'headerOrder' | 'menuOrder';

const SEPARATOR = ',';
const MENU_REST_ORDER = 1000;
const MENU_MAIN_ORDER = 2000;
// These stay above everything, as they are offered only in special cases
const MENU_TOP_ICONS: IconName[] = ['gift', 'gram-outline', 'send-outline', 'schedule', 'replies', 'close'];
export const MENU_MAIN_ITEMS = ['reply', 'copy', 'forward', 'delete'];

export const LAYOUT_ITEMS: Record<LayoutKey, LayoutItem[]> = {
  tabOrder: [
    { id: 'calls', icon: 'phone-filled', title: 'Звонки', hiddenBy: 'hideCallsTab' },
    { id: 'news', icon: 'news', title: 'Новости', hiddenBy: 'hideNewsTab' },
    { id: 'music', icon: 'music', title: 'Музыка', hiddenBy: 'hideMusicTab' },
    { id: 'chats', icon: 'chat-badge', title: 'Чаты' },
    { id: 'settings', icon: 'settings-filled', title: 'Настройки' },
  ],
  pillOrder: [
    { id: 'chats', icon: 'chat-badge', title: 'Чаты' },
    { id: 'contacts', icon: 'user', title: 'Контакты', hiddenBy: 'pillNoContacts' },
    { id: 'calls', icon: 'phone', title: 'Звонки', shownBy: 'pillCalls' },
    { id: 'news', icon: 'news', title: 'Новости', shownBy: 'pillNews' },
    { id: 'music', icon: 'music', title: 'Музыка', shownBy: 'pillMusic' },
    { id: 'settings', icon: 'settings', title: 'Настройки' },
    { id: 'profile', icon: 'user', title: 'Профиль', hiddenBy: 'pillNoProfile' },
  ],
  headerOrder: [
    { id: 'search', icon: 'search', title: 'Поиск', shownBy: 'headerSearch' },
    { id: 'call', icon: 'phone', title: 'Звонок', shownBy: 'headerCall' },
    { id: 'more', icon: 'more', title: 'Меню чата' },
  ],
  menuOrder: [
    { id: 'reply', icon: 'reply', title: 'Ответить' },
    { id: 'edit', icon: 'edit', title: 'Изменить' },
    { id: 'copy', icon: 'copy', title: 'Скопировать', icons: ['copy', 'copy-media'] },
    { id: 'link', icon: 'link', title: 'Копировать ссылку', hiddenBy: 'hideMenuLink' },
    { id: 'pin', icon: 'pin', title: 'Закрепить', icons: ['pin', 'unpin'], hiddenBy: 'hideMenuPin' },
    { id: 'download', icon: 'download', title: 'Скачать' },
    { id: 'forward', icon: 'forward', title: 'Переслать' },
    { id: 'menuSave', icon: 'saved-messages', title: 'В Избранное', shownBy: 'menuSave' },
    { id: 'menuRepeat', icon: 'reload', title: 'Повторить', shownBy: 'menuRepeat' },
    { id: 'menuTranslate', icon: 'language', title: 'Перевести', shownBy: 'menuTranslate' },
    { id: 'menuPicture', icon: 'media', title: 'Картинкой', shownBy: 'menuPicture' },
    { id: 'menuAi', icon: 'ai', title: 'Спросить ИИ', shownBy: 'menuAi' },
    { id: 'menuTranscribe', icon: 'transcribe', title: 'Расшифровать', shownBy: 'menuTranscribe' },
    { id: 'menuCopyId', icon: 'hashtag', title: 'Скопировать ID', shownBy: 'menuCopyId' },
    { id: 'menuCopySender', icon: 'user', title: 'ID отправителя', shownBy: 'menuCopySender' },
    { id: 'menuSpeak', icon: 'speaker', title: 'Прочитать вслух', shownBy: 'menuSpeak' },
    { id: 'menuStats', icon: 'sort-by-number', title: 'Слова и символы', shownBy: 'menuStats' },
    { id: 'menuHideSender', icon: 'delete-user', title: 'Теневой бан', shownBy: 'menuHideSender' },
    { id: 'menuDetails', icon: 'info', title: 'Подробности', shownBy: 'menuDetails' },
    { id: 'plugins', icon: 'bot-commands-filled', title: 'Пункты плагинов' },
    { id: 'select', icon: 'select', title: 'Выбрать', hiddenBy: 'hideMenuSelect' },
    { id: 'report', icon: 'flag', title: 'Пожаловаться', hiddenBy: 'hideMenuReport' },
    { id: 'delete', icon: 'delete', title: 'Удалить' },
  ],
};

export function readLayout(key: LayoutKey, value: string) {
  const items = LAYOUT_ITEMS[key];
  const saved = [...new Set(value.split(SEPARATOR))].filter((id) => items.some((item) => item.id === id));
  if (!saved.length) return items;

  // Items added in later versions go after the ones they follow by default
  const ids = items.reduce((result, { id }, index) => {
    if (result.includes(id)) return result;
    const previous = index ? result.indexOf(items[index - 1].id) : -1;
    return [...result.slice(0, previous + 1), id, ...result.slice(previous + 1)];
  }, saved);
  return ids.map((id) => items.find((item) => item.id === id)!);
}

/** Puts the visible items in a new order, and the hidden ones keep their places */
export function writeLayout(items: LayoutItem[], shownIds: string[]) {
  const queue = [...shownIds];
  return items.map(({ id }) => (shownIds.includes(id) ? queue.shift()! : id)).join(SEPARATOR);
}

export function buildLayoutStyles(getValue: (key: LayoutKey) => string) {
  const rules: string[] = [];

  if (getValue('headerOrder')) {
    readLayout('headerOrder', getValue('headerOrder')).forEach(({ id }, index) => {
      rules.push(`.HeaderActions > .mg-header-${id} { order: ${index + 1}; }`);
    });
  }

  if (getValue('menuOrder')) {
    const list = '.MessageContextMenu .MessageContextMenu_items';
    rules.push(`body:not(.mg-menuGroup) ${list}, body .mg-lift-menu.mg-lift-menu ${list.split(' ')[1]} {
      display: flex; flex-direction: column; }
      ${list}:empty { display: none !important; }
      ${list} > * { flex-shrink: 0; order: ${MENU_REST_ORDER}; }`);
    rules.push(`${MENU_TOP_ICONS.map((icon) => `${list} > .MenuItem:has(> .icon-${icon})`).join(', ')} { order: 0; }`);

    readLayout('menuOrder', getValue('menuOrder')).forEach(({ id, icon, icons = [icon] }, index) => {
      const getSelector = (parent: string) => icons.map((name) => `${parent} > :has(> .icon-${name})`).join(', ');
      rules.push(`${getSelector(list)}, ${getSelector('.MessageContextMenu .MessageContextMenu_actions')} {
        order: ${index + 1}; }`);
      if (MENU_MAIN_ITEMS.includes(id)) {
        rules.push(`${getSelector(`body.mg-menuGroup .MessageContextMenu:not(.mg-lift-menu) ${list.split(' ')[1]}`)} {
          order: ${MENU_MAIN_ORDER + index} !important; }`);
      }
    });
  }

  return rules.join('\n');
}
