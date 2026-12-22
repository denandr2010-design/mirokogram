import type { IconName } from '../../types/icons';

// The rows of a profile: the usual ones may change places or be hidden, and own ones may be added

export type RowId = 'music' | 'phone' | 'username' | 'id' | 'bio' | 'birthday' | 'hours' | 'location';
export type OwnBlockType = 'text' | 'link' | 'picture';
export type BlockColor = 'blue' | 'gray' | 'green' | 'orange' | 'pink' | 'purple' | 'red';

export type OwnBlock = {
  id: string;
  type: OwnBlockType;
  isHidden: boolean;
  title: string;
  text: string;
  url: string;
  icon: IconName;
  color: BlockColor;
  isCentered: boolean;
  // The place of the picture in the store, from 1
  slot: number;
};
export type RowBlock = { id: RowId; type: 'row'; isHidden: boolean };
export type Block = OwnBlock | RowBlock;

export const ROW_TITLES: Record<RowId, [title: string, icon: IconName]> = {
  music: ['Музыка', 'music-note'],
  phone: ['Номер телефона', 'phone-filled'],
  username: ['Имя пользователя', 'mention-filled'],
  id: ['ID', 'info-filled'],
  bio: ['О себе', 'info-filled'],
  birthday: ['День рождения', 'gift-filled'],
  hours: ['Часы работы', 'clock-filled'],
  location: ['Адрес', 'location-filled'],
};
export const BLOCK_ICONS: [value: IconName, label: string][] = [
  ['link', 'Ссылка'], ['web-filled', 'Сайт'], ['star', 'Звезда'], ['heart', 'Сердце'], ['bolt', 'Молния'],
  ['music-note', 'Музыка'], ['play', 'Видео'], ['channel', 'Канал'], ['group', 'Группа'], ['gift', 'Подарок'],
  ['tag', 'Скидка'], ['brush', 'Кисть'], ['code', 'Код'], ['info-filled', 'Инфо'], ['lamp', 'Идея'],
];
export const BLOCK_COLORS: [value: BlockColor, label: string][] = [
  ['blue', 'Синий'], ['green', 'Зелёный'], ['red', 'Красный'], ['orange', 'Оранжевый'], ['purple', 'Фиолетовый'],
  ['pink', 'Розовый'], ['gray', 'Серый'],
];
export const MAX_OWN_BLOCKS = 10;
export const BLOCK_SLOTS = 4;
export const MAX_TITLE_LENGTH = 80;
export const MAX_TEXT_LENGTH = 200;
const MAX_URL_LENGTH = 200;

const ROW_IDS = Object.keys(ROW_TITLES) as RowId[];
const OWN_ID = /^o\d{1,6}$/;
const URL_PATTERN = /^https?:\/\/[\p{L}\d][\p{L}\d.-]*\.[\p{L}\d-]{2,}(?::\d+)?(?:[/?#][^\s"'<>\\]*)?$/iu;
const USERNAME = /^@([a-z]\w{3,31})$/i;

export function parseBlocks(source: unknown): Block[] {
  if (!Array.isArray(source)) return [];
  const seenIds = new Set<string>();
  let ownCount = 0;
  return source.flatMap((item): Block[] => {
    if (!item || typeof item !== 'object') return [];
    const {
      id, type, isHidden, title, text, url, icon, color, isCentered, slot,
    } = item as Record<string, unknown>;
    if (typeof id !== 'string' || seenIds.has(id)) return [];
    seenIds.add(id);
    if (ROW_IDS.includes(id as RowId)) return [{ id: id as RowId, type: 'row', isHidden: isHidden === true }];
    if (!OWN_ID.test(id) || (type !== 'text' && type !== 'link' && type !== 'picture')) return [];
    if (++ownCount > MAX_OWN_BLOCKS) return [];
    return [{
      id,
      type,
      isHidden: isHidden === true,
      title: cutText(title, MAX_TITLE_LENGTH),
      text: cutText(text, MAX_TEXT_LENGTH),
      url: typeof url === 'string' ? url.slice(0, MAX_URL_LENGTH) : '',
      icon: BLOCK_ICONS.find(([value]) => value === icon)?.[0] || BLOCK_ICONS[0][0],
      color: BLOCK_COLORS.find(([value]) => value === color)?.[0] || BLOCK_COLORS[0][0],
      isCentered: isCentered === true,
      slot: Number.isInteger(slot) && Number(slot) >= 1 && Number(slot) <= BLOCK_SLOTS ? Number(slot) : 0,
    }];
  });
}

/** Adds the usual rows that the saved list doesn't have */
export function fillBlocks(blocks: Block[]): Block[] {
  const missing = ROW_IDS.filter((id) => !blocks.some((block) => block.id === id));
  return [...blocks, ...missing.map((id): RowBlock => ({ id, type: 'row', isHidden: false }))];
}

export function buildOwnBlock(type: OwnBlockType, blocks: Block[], slot = 0): OwnBlock {
  const numbers = blocks.filter((block) => block.type !== 'row').map((block) => Number(block.id.slice(1)));
  return {
    id: `o${Math.max(0, ...numbers) + 1}`,
    type,
    isHidden: false,
    title: type === 'text' ? 'Мой текст' : type === 'link' ? 'Моя кнопка' : '',
    text: '',
    url: '',
    icon: BLOCK_ICONS[0][0],
    color: BLOCK_COLORS[0][0],
    isCentered: false,
    slot,
  };
}

/** Only sites and Telegram names are opened, as a block of another person may hold anything */
export function getBlockUrl(url: string) {
  const text = url.trim();
  const username = text.match(USERNAME)?.[1];
  if (username) return `https://t.me/${username}`;
  const link = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  return URL_PATTERN.test(link) ? link : undefined;
}

function cutText(value: unknown, maxLength: number) {
  return typeof value === 'string' ? value.slice(0, maxLength) : '';
}
