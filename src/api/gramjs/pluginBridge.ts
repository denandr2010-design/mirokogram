import { Api as GramJs } from '../../lib/gramjs';

import type { PluginTlObject } from '../types';

import { SERVICE_NOTIFICATIONS_USER_ID } from '../../config';
import { throttle } from '../../util/schedulers';
import { buildApiPeerId } from './apiBuilders/peers';
import { setEntityListener } from './helpers/localDb';
import { sendImmediateApiUpdate } from './updates/apiUpdateEmitter';
import localDb from './localDb';

// Bridges raw Telegram objects between GramJS and plugins written for the Android client.
// Objects travel as JSON in the Android naming: `TL_messages_setTyping`, snake_case fields.

type ArgConfig = {
  isVector: boolean;
  isFlag: boolean;
  flagGroup: number;
  flagIndex: number;
  flagIndicator: boolean;
  type: string;
};
export type VirtualClassStatic = {
  new(args: Record<string, unknown>): AnyLiteral;
  className: string;
  classType: 'constructor' | 'request';
  argsConfig: Record<string, ArgConfig>;
};

const ENTITIES_THROTTLE = 500;
const MAX_INITIAL_ENTITIES = 4000;
const LONG_TYPES = new Set(['long', 'int128', 'int256']);
const VIRTUAL_FIELDS = new Set(['CONSTRUCTOR_ID', 'SUBCLASS_OF_ID', 'className', 'classType', 'originalArgs']);
const USER_INPUTS = new Set(['InputPeerUser', 'InputUser', 'InputPeerUserFromMessage', 'InputUserFromMessage']);
// What a message from the chat with login codes keeps for plugins
const SERVICE_MESSAGE_FIELDS = new Set(['flags', 'flags2', 'out', 'id', 'peerId', 'fromId', 'date']);
// Not needed by plugins and too heavy to copy with every update
const SKIPPED_ENTITY_FIELDS = new Set(['photo', 'emojiStatus', 'color', 'profileColor', 'restrictionReason']);

// These arrive many times per minute, so plugins get them only after hooking them by name
const NOISY_UPDATES = new Set([
  'UpdateUserStatus', 'UpdateUserTyping', 'UpdateChatUserTyping', 'UpdateChannelUserTyping',
  'UpdateChannelMessageViews',
  'UpdateChannelMessageForwards', 'UpdateMessageReactions', 'UpdateGroupCall', 'UpdateGroupCallParticipants',
  'UpdateReadHistoryOutbox', 'UpdateReadChannelOutbox', 'UpdateWebPage', 'UpdateMessagePoll', 'UpdateDraftMessage',
  'UpdateMessageID', 'UpdateChannelWebPage', 'UpdateConnectionState', 'UpdateServerTimeOffset',
]);

let hookNames: string[] = [];
let areUpdatesEnabled = false;
let pendingEntities = new Map<string, GramJs.TypeUser | GramJs.TypeChat>();

export function togglePluginUpdates(isEnabled: boolean) {
  areUpdatesEnabled = isEnabled;
  setEntityListener(isEnabled ? forwardEntityToPlugins : undefined);
  if (!isEnabled) pendingEntities.clear();
}

export function setPluginHookNames(names: string[]) {
  hookNames = names;
}

export function getPluginEntities() {
  return JSON.stringify({
    users: Object.values(localDb.users).slice(-MAX_INITIAL_ENTITIES).map(serializeEntity),
    chats: Object.values(localDb.chats).slice(-MAX_INITIAL_ENTITIES).map(serializeEntity),
  });
}

export function forwardUpdateToPlugins(update: AnyLiteral) {
  if (!areUpdatesEnabled || !update?.className) return;
  if (NOISY_UPDATES.has(update.className)) {
    const androidName = toAndroidName(update.className);
    const isHooked = hookNames.some((name) => name !== 'TL_updates' && androidName.includes(name));
    if (!isHooked) return;
  }

  const { message, peerId, userId } = update;
  // Login codes arrive from this chat, plugins never see it
  const isServiceUpdate = update instanceof GramJs.UpdateServiceNotification
    || getIsServicePeer(message?.peerId) || getIsServicePeer(peerId)
    || String(userId) === SERVICE_NOTIFICATIONS_USER_ID;
  if (isServiceUpdate) return;

  flushEntities();
  sendImmediateApiUpdate({
    '@type': 'pluginTlUpdate',
    json: JSON.stringify({
      update: serializeTl(update) as PluginTlObject,
      users: update._entities?.filter((entity: AnyLiteral) => entity instanceof GramJs.User).map(serializeEntity),
      chats: update._entities?.filter((entity: AnyLiteral) => !(entity instanceof GramJs.User)).map(serializeEntity),
    }),
  });
}

function forwardEntityToPlugins(entity: GramJs.TypeUser | GramJs.TypeChat) {
  if (!areUpdatesEnabled) return;
  pendingEntities.set(`${entity.className}${String(entity.id)}`, entity);
  flushEntitiesThrottled();
}

const flushEntitiesThrottled = throttle(flushEntities, ENTITIES_THROTTLE, false);

function flushEntities() {
  if (!pendingEntities.size) return;
  const entities = Array.from(pendingEntities.values());
  pendingEntities = new Map();
  sendImmediateApiUpdate({
    '@type': 'pluginTlUpdate',
    json: JSON.stringify({
      users: entities.filter((entity) => entity instanceof GramJs.User).map(serializeEntity),
      chats: entities.filter((entity) => !(entity instanceof GramJs.User)).map(serializeEntity),
    }),
  });
}

function getIsServicePeer(peer?: AnyLiteral) {
  return peer?.className === 'PeerUser' && String(peer.userId) === SERVICE_NOTIFICATIONS_USER_ID;
}

function snakeToCamel(name: string) {
  return name === 'self' ? 'isSelf' : name.replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
}

function camelToSnake(name: string) {
  return name === 'isSelf' ? 'self' : name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
}

function capitalize(name: string) {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function toAndroidName(className: string) {
  const parts = className.split('.');
  const name = parts.pop()!;
  return `TL_${parts.length ? `${parts[0]}_` : ''}${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

function findClass(androidName: string): VirtualClassStatic | undefined {
  const name = androidName.replace(/^TL_/, '').replace(/_layer\d+$/, '');
  const [namespace, ...rest] = name.split('_');
  const nested = rest.length ? (GramJs as AnyLiteral)[namespace] : undefined;
  if (nested && typeof nested === 'object') {
    const found = nested[capitalize(snakeToCamel(rest.join('_')))];
    if (found) return found;
  }
  return (GramJs as AnyLiteral)[capitalize(snakeToCamel(name))];
}

export function buildTlObject(source: PluginTlObject, expectedType?: string): AnyLiteral {
  const special = buildInputEntity(source, expectedType);
  if (special) return special;

  const TlClass = findClass(source._);
  if (typeof TlClass !== 'function') throw new Error(`${source._}: unknown type`);

  const fields: Record<string, unknown> = {};
  Object.entries(source).forEach(([key, value]) => {
    fields[snakeToCamel(key)] = value;
  });

  const args: Record<string, unknown> = {};
  Object.entries(TlClass.argsConfig).forEach(([key, config]) => {
    if (config.flagIndicator) return;
    let value = fields[key];

    if (config.isFlag) {
      // Android objects keep zeros and empty values in unset optional fields, the flag tells them apart
      const flags = Number(fields[config.flagGroup > 1 ? `flags${config.flagGroup}` : 'flags'] || 0);
      const isFlagSet = Boolean(flags & (1 << config.flagIndex));
      const isEmpty = value === undefined || value === false || value === 0 || value === ''
        || (Array.isArray(value) && !value.length);
      if (isEmpty && !(isFlagSet && value !== undefined)) return;
    }

    if (key === 'randomId' && config.type === 'long' && !config.isVector && !value) {
      value = String(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER));
    }

    args[key] = config.isVector
      ? (Array.isArray(value) ? value : []).map((item) => buildTlValue(item, config.type, key))
      : buildTlValue(value, config.type, key);
  });

  // Checked on the result, because one class answers to many spellings of its name
  const isServiceUser = USER_INPUTS.has(TlClass.className) && String(args.userId) === SERVICE_NOTIFICATIONS_USER_ID;
  if (isServiceUser) throw new Error('PEER_ID_INVALID');

  return new TlClass(args);
}

function buildTlValue(value: unknown, type: string, key: string): unknown {
  if (LONG_TYPES.has(type)) return BigInt((value as string | number | undefined) || 0);

  switch (type) {
    case 'int':
    case 'double':
    case 'date':
      return Number(value || 0);
    case 'string':
      return typeof value === 'number' ? String(value) : (value) || '';
    case 'Bool':
    case 'true':
      return Boolean(value);
    case 'bytes':
      return base64ToBytes((value as { $b?: string } | undefined)?.$b || '');
    default:
      if (!value || typeof value !== 'object' || !('_' in value)) throw new Error(`Field ${key} (${type}) is missing`);
      return buildTlObject(value as PluginTlObject, type);
  }
}

// Plugins know peers only by id: access hashes are taken from the client's own database
function buildInputEntity(source: PluginTlObject, expectedType?: string) {
  const name = source._.replace(/^TL_/, '');
  const rawId = source.user_id ?? source.channel_id;
  const isUser = name === 'inputPeerUser' || name === 'inputUser';
  const isChannel = name === 'inputPeerChannel' || name === 'inputChannel';

  if ((name === 'inputPeerSelf' || name === 'inputUserSelf') && expectedType) {
    return expectedType === 'InputUser' ? new GramJs.InputUserSelf() : new GramJs.InputPeerSelf();
  }
  if ((!isUser && !isChannel) || rawId === undefined) return undefined;

  const id = BigInt(rawId as string);
  // Otherwise a plugin could forward a login code to another chat
  if (isUser && id === BigInt(SERVICE_NOTIFICATIONS_USER_ID)) throw new Error('PEER_ID_INVALID');

  const entity = isUser
    ? localDb.users[buildApiPeerId(id, 'user')]
    : localDb.chats[buildApiPeerId(id, 'channel')] as GramJs.Channel | undefined;
  const accessHash = source.access_hash && source.access_hash !== '0'
    ? BigInt(source.access_hash as string) : entity?.accessHash;
  if (accessHash === undefined) throw new Error('PEER_ID_INVALID');

  if (isUser) {
    return expectedType === 'InputUser' || (!expectedType && name === 'inputUser')
      ? new GramJs.InputUser({ userId: id, accessHash })
      : new GramJs.InputPeerUser({ userId: id, accessHash });
  }
  return expectedType === 'InputChannel' || (!expectedType && name === 'inputChannel')
    ? new GramJs.InputChannel({ channelId: id, accessHash })
    : new GramJs.InputPeerChannel({ channelId: id, accessHash });
}

function serializeEntity(entity: GramJs.TypeUser | GramJs.TypeChat) {
  return serializeTl(entity, SKIPPED_ENTITY_FIELDS) as PluginTlObject;
}

export function serializeTl(value: any, skippedFields?: Set<string>): unknown {
  if (value === undefined) return undefined;
  if (typeof value === 'bigint') {
    return value <= Number.MAX_SAFE_INTEGER && value >= Number.MIN_SAFE_INTEGER ? Number(value) : { $n: String(value) };
  }
  if (typeof value !== 'object') return value;
  if (value instanceof Uint8Array) return { $b: bytesToBase64(value) };
  if (Array.isArray(value)) return value.map((item) => serializeTl(item));
  if (!value.className) return undefined;

  const result: AnyLiteral = { _: toAndroidName(value.className) };
  const { argsConfig } = value.constructor as VirtualClassStatic;
  if (!argsConfig) return result;

  // The message with a login code may also come within a list
  const isServiceMessage = getIsServicePeer(value.peerId);

  Object.entries(argsConfig).forEach(([key, config]) => {
    if (VIRTUAL_FIELDS.has(key) || skippedFields?.has(key)) return;
    if (isServiceMessage && !SERVICE_MESSAGE_FIELDS.has(key)) return;
    const field = value[key];
    if (config.flagIndicator) {
      if (field !== undefined) result[camelToSnake(key)] = field;
      return;
    }
    if (field !== undefined) {
      result[camelToSnake(key)] = serializeTl(field);
    } else if (config.isVector) {
      result[camelToSnake(key)] = [];
    } else if (config.type === 'true' || config.type === 'Bool') {
      result[camelToSnake(key)] = false;
    } else if (config.type === 'int' || config.type === 'long' || config.type === 'double') {
      result[camelToSnake(key)] = 0;
    }
  });

  return result;
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string) {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}
