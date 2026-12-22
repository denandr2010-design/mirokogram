import { getFeatureText, setFeature } from '../features';
import { type Block, parseBlocks } from './blocks';
import {
  type AvatarPlace, type Decor, MAX_DECORS, parseDecors, parsePlaceLook, type PlaceLook,
} from './look';

const DECORS_KEY = 'decorList';
const BLOCKS_KEY = 'profileBlocks';
const PLACE_KEYS = { list: 'listAvatar', chat: 'chatAvatar' };

export function getOwnDecors(place: AvatarPlace = 'profile') {
  return place === 'profile' ? parseDecors(readJson(DECORS_KEY)) : getOwnPlaceLook(place).decors;
}

export function setOwnDecors(decors: Decor[], place: AvatarPlace = 'profile') {
  if (place !== 'profile') {
    setOwnPlaceLook(place, { decors: decors.slice(0, MAX_DECORS) });
    return;
  }
  setFeature(DECORS_KEY, JSON.stringify(decors.slice(0, MAX_DECORS)));
  if (decors.length) setFeature('profileLook', true);
}

export function getOwnPlaceLook(place: 'list' | 'chat') {
  return parsePlaceLook(readJson(PLACE_KEYS[place]));
}

export function setOwnPlaceLook(place: 'list' | 'chat', changes: Partial<PlaceLook>) {
  setFeature(PLACE_KEYS[place], JSON.stringify({ ...getOwnPlaceLook(place), ...changes }));
  setFeature('profileLook', true);
  if (changes.mode === 'own') setFeature('profileLookInChats', true);
}

export function getOwnBlocks() {
  return parseBlocks(readJson(BLOCKS_KEY));
}

export function setOwnBlocks(blocks: Block[]) {
  setFeature(BLOCKS_KEY, blocks.length ? JSON.stringify(blocks) : '');
  if (blocks.length) setFeature('profileLook', true);
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(getFeatureText(key) || '[]');
  } catch {
    return [];
  }
}
