import { Api as GramJs } from '../../../lib/gramjs';
import { generateRandomBigInt } from '../../../lib/gramjs/Helpers';

import { buildApiPeerId } from '../apiBuilders/peers';
import { buildInputPeer, DEFAULT_PRIMITIVES } from '../gramjsBuilders';
import localDb from '../localDb';
import { invokeRequest, uploadFile } from './client';

// The looks of Mirokogram users are messages in one public group. Telegram itself vouches for who has sent each, so
// nobody can dress up another person, and no server is needed.

export type ApiLookMessage = {
  id: number;
  userId: string;
  text: string;
  documentId?: string;
  mimeType?: string;
  size?: number;
};

export type ApiStoreMessage = {
  id: number;
  date: number;
  userId?: string;
  text: string;
  isService?: boolean;
};

export type ApiLookPart = {
  text: string;
  file?: File;
  // The text names the file, so a message with the same text already has it
  canReuse?: true;
};

export type ApiStoreReference = { id: string; accessHash: string };

const PAGE_SIZE = 100;
const MAX_PAGES = 15;
const MAX_HISTORY_PAGES = 10;
const IGNORED = { shouldIgnoreUpdates: true };

// Telegram limits how often a name may be looked up, and the application is started many times a day
const NO_STORE_ERRORS = new Set(['USERNAME_NOT_OCCUPIED', 'USERNAME_INVALID']);

let store: GramJs.Channel | undefined;

export async function fetchLooks({ username, tag, reference }: {
  username: string; tag: string; reference?: ApiStoreReference;
}) {
  if (!store && reference) store = await fetchStore(reference);
  const channel = await resolveStore(username);
  if (!channel) return { isMissing: true as const };

  const messages: ApiLookMessage[] = [];
  let offsetId = 0;
  let isComplete = false;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await searchStore(channel, tag, offsetId);
    if (!page) {
      if (!i) return undefined;
      break;
    }
    messages.push(...page.map(buildLookMessage).filter(Boolean));
    if (page.length < PAGE_SIZE) {
      isComplete = true;
      break;
    }
    offsetId = page[page.length - 1].id;
  }
  return {
    messages,
    isComplete,
    ownerId: await fetchOwnerId(channel),
    isOwner: Boolean(channel.creator),
    reference: { id: String(channel.id), accessHash: String(channel.accessHash) },
  };
}

// Everything in the group since the given message, for its owner to clean
export async function fetchStoreHistory({ username, minId }: { username: string; minId: number }) {
  const channel = await resolveStore(username);
  if (!channel?.creator) return undefined;

  const messages: ApiStoreMessage[] = [];
  let offsetId = 0;
  for (let i = 0; i < MAX_HISTORY_PAGES; i++) {
    const result = await invokeRequest(new GramJs.messages.GetHistory({
      peer: buildStorePeer(channel),
      offsetId,
      offsetDate: DEFAULT_PRIMITIVES.INT,
      addOffset: DEFAULT_PRIMITIVES.INT,
      limit: PAGE_SIZE,
      maxId: DEFAULT_PRIMITIVES.INT,
      minId,
      hash: DEFAULT_PRIMITIVES.BIGINT,
    }), { shouldIgnoreErrors: true });
    if (!result || !('messages' in result) || !result.messages.length) break;
    messages.push(...result.messages.map(buildStoreMessage).filter(Boolean));
    if (result.messages.length < PAGE_SIZE) break;
    offsetId = result.messages[result.messages.length - 1].id;
  }
  return messages;
}

export async function deleteStoreMessages({ username, ids }: { username: string; ids: number[] }) {
  const channel = await resolveStore(username);
  if (!channel?.creator) return false;
  for (let i = 0; i < ids.length; i += PAGE_SIZE) {
    const result = await invokeRequest(new GramJs.channels.DeleteMessages({
      channel: buildStoreInput(channel), id: ids.slice(i, i + PAGE_SIZE),
    }), IGNORED);
    if (!result) return false;
  }
  return true;
}

// Without a date the ban has no end. Everything that the user has sent to the group goes too
export async function banInStore({ username, userId, untilDate = 0 }: {
  username: string; userId: string; untilDate?: number;
}) {
  const channel = await resolveStore(username);
  const accessHash = localDb.users[userId]?.accessHash;
  if (!channel?.creator || accessHash === undefined) return false;
  const participant = buildInputPeer(userId, String(accessHash));
  const input = buildStoreInput(channel);

  const isBanned = await invokeRequest(new GramJs.channels.EditBanned({
    channel: input,
    participant,
    bannedRights: new GramJs.ChatBannedRights({ viewMessages: true, sendMessages: true, untilDate }),
  }), IGNORED);
  if (!isBanned) return false;
  await invokeRequest(new GramJs.channels.DeleteParticipantHistory({ channel: input, participant }), IGNORED);
  return true;
}

export async function publishLook({ username, tag, parts, clearedPrefixes }: {
  username: string; tag: string; parts: ApiLookPart[]; clearedPrefixes: string[];
}) {
  const channel = await resolveStore(username);
  if (!channel) return false;
  const peer = buildStorePeer(channel);
  const input = buildStoreInput(channel);

  // The group is joined only for the time of sending. Its owner and those who are in it already stay there
  const isGuest = Boolean(channel.left) && !channel.creator;
  if (isGuest) await invokeRequest(new GramJs.channels.JoinChannel({ channel: input }), { shouldThrow: true });
  try {
    const old = await searchStore(channel, tag, 0, new GramJs.InputPeerSelf()) || [];
    const reused = new Set<number>();
    for (const { text, file, canReuse } of parts) {
      const same = canReuse && old.find((message) => message.message === text && message.media);
      if (same) {
        reused.add(same.id);
        continue;
      }
      const media = file && new GramJs.InputMediaUploadedDocument({
        file: await uploadFile(file),
        mimeType: file.type,
        attributes: [new GramJs.DocumentAttributeFilename({ fileName: file.name })],
        forceFile: true,
        nosoundVideo: true,
      });
      const common = { peer, message: text, randomId: generateRandomBigInt(), silent: true as const };
      await invokeRequest(media ? new GramJs.messages.SendMedia({ ...common, media })
        : new GramJs.messages.SendMessage({ ...common, noWebpage: true }), { ...IGNORED, shouldThrow: true });
    }
    const outdated = old.filter(({ id, message }) => (
      !reused.has(id) && clearedPrefixes.some((prefix) => message.startsWith(prefix))));
    if (outdated.length) {
      await invokeRequest(new GramJs.channels.DeleteMessages({
        channel: input, id: outdated.map(({ id }) => id),
      }), IGNORED);
    }
  } finally {
    if (isGuest) await invokeRequest(new GramJs.channels.LeaveChannel({ channel: input }));
  }
  return true;
}

export async function createLooksStore({ username, title, about }: {
  username: string; title: string; about: string;
}) {
  const isFree = await invokeRequest(new GramJs.channels.CheckUsername({
    channel: new GramJs.InputChannelEmpty(), username,
  }), { shouldThrow: true });
  if (!isFree) return false;

  const result = await invokeRequest(new GramJs.channels.CreateChannel({ megagroup: true, title, about }), {
    shouldThrow: true,
  });
  const channel = result && 'chats' in result
    ? result.chats.find((chat): chat is GramJs.Channel => chat instanceof GramJs.Channel) : undefined;
  if (!channel) return false;
  await invokeRequest(new GramJs.channels.UpdateUsername({ channel: buildStoreInput(channel), username }), {
    shouldThrow: true,
  });
  store = channel;
  // Nothing but looks is meant to be there
  await invokeRequest(new GramJs.messages.EditChatDefaultBannedRights({
    peer: buildStorePeer(channel),
    bannedRights: new GramJs.ChatBannedRights({
      sendStickers: true,
      sendGifs: true,
      sendGames: true,
      sendInline: true,
      embedLinks: true,
      sendPolls: true,
      sendVoices: true,
      sendRoundvideos: true,
      changeInfo: true,
      inviteUsers: true,
      pinMessages: true,
      untilDate: 0,
    }),
  }));
  return true;
}

async function resolveStore(username: string) {
  if (store) return store;
  try {
    const result = await invokeRequest(new GramJs.contacts.ResolveUsername({ username }), { shouldThrow: true });
    if (!result) throw new Error('Not connected');
    store = result.chats.find((chat): chat is GramJs.Channel => (
      chat instanceof GramJs.Channel && Boolean(chat.megagroup)));
    return store;
  } catch (err) {
    if (NO_STORE_ERRORS.has((err as { errorMessage?: string }).errorMessage || '')) return undefined;
    throw err;
  }
}

async function fetchStore({ id, accessHash }: ApiStoreReference) {
  const result = await invokeRequest(new GramJs.channels.GetChannels({
    id: [new GramJs.InputChannel({ channelId: BigInt(id), accessHash: BigInt(accessHash) })],
  }), { shouldIgnoreErrors: true });
  return result?.chats.find((chat): chat is GramJs.Channel => (
    chat instanceof GramJs.Channel && Boolean(chat.accessHash)));
}

async function searchStore(channel: GramJs.Channel, tag: string, offsetId: number, fromId?: GramJs.TypeInputPeer) {
  const result = await invokeRequest(new GramJs.messages.Search({
    peer: buildStorePeer(channel),
    q: tag,
    fromId,
    filter: new GramJs.InputMessagesFilterEmpty(),
    minDate: DEFAULT_PRIMITIVES.INT,
    maxDate: DEFAULT_PRIMITIVES.INT,
    offsetId,
    addOffset: DEFAULT_PRIMITIVES.INT,
    limit: PAGE_SIZE,
    maxId: DEFAULT_PRIMITIVES.INT,
    minId: DEFAULT_PRIMITIVES.INT,
    hash: DEFAULT_PRIMITIVES.BIGINT,
  }), { shouldIgnoreErrors: true });
  if (!result || !('messages' in result)) return undefined;
  return result.messages.filter((message): message is GramJs.Message => message instanceof GramJs.Message);
}

async function fetchOwnerId(channel: GramJs.Channel) {
  const result = await invokeRequest(new GramJs.channels.GetParticipants({
    channel: buildStoreInput(channel),
    filter: new GramJs.ChannelParticipantsAdmins(),
    offset: DEFAULT_PRIMITIVES.INT,
    limit: PAGE_SIZE,
    hash: DEFAULT_PRIMITIVES.BIGINT,
  }), { shouldIgnoreErrors: true });
  if (!result || !('participants' in result)) return undefined;
  const owner = result.participants.find((participant) => participant instanceof GramJs.ChannelParticipantCreator);
  return owner && buildApiPeerId((owner).userId, 'user');
}

function buildLookMessage({ id, fromId, message, media }: GramJs.Message): ApiLookMessage | undefined {
  if (!(fromId instanceof GramJs.PeerUser)) return undefined;
  const document = media instanceof GramJs.MessageMediaDocument && media.document instanceof GramJs.Document
    ? media.document : undefined;
  return {
    id,
    userId: buildApiPeerId(fromId.userId, 'user'),
    text: message,
    documentId: document && String(document.id),
    mimeType: document?.mimeType,
    size: document && Number(document.size),
  };
}

function buildStoreMessage(message: GramJs.TypeMessage): ApiStoreMessage | undefined {
  if (message instanceof GramJs.MessageEmpty) return undefined;
  const { id, date, fromId } = message;
  return {
    id,
    date,
    userId: fromId instanceof GramJs.PeerUser ? buildApiPeerId(fromId.userId, 'user') : undefined,
    text: message instanceof GramJs.Message ? message.message : '',
    // The record of the creation of the group stays
    isService: message instanceof GramJs.MessageService
      && !(message.action instanceof GramJs.MessageActionChannelCreate) ? true : undefined,
  };
}

function buildStoreInput({ id, accessHash }: GramJs.Channel) {
  return new GramJs.InputChannel({ channelId: id, accessHash: accessHash! });
}

function buildStorePeer({ id, accessHash }: GramJs.Channel) {
  return new GramJs.InputPeerChannel({ channelId: id, accessHash: accessHash! });
}
