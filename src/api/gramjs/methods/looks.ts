import { Api as GramJs } from '../../../lib/gramjs';
import { generateRandomBigInt } from '../../../lib/gramjs/Helpers';

import { buildApiPeerId } from '../apiBuilders/peers';
import { DEFAULT_PRIMITIVES } from '../gramjsBuilders';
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

export type ApiLookPart = { text: string; file?: File };

const PAGE_SIZE = 100;
const MAX_PAGES = 15;
const IGNORED = { shouldIgnoreUpdates: true };

let store: GramJs.Channel | undefined;

export async function fetchLooks({ username, tag }: { username: string; tag: string }) {
  const channel = await resolveStore(username);
  if (!channel) return undefined;

  const messages: ApiLookMessage[] = [];
  let offsetId = 0;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await searchStore(channel, tag, offsetId);
    if (!page) {
      if (!i) return undefined;
      break;
    }
    messages.push(...page.map(buildLookMessage).filter(Boolean));
    if (page.length < PAGE_SIZE) break;
    offsetId = page[page.length - 1].id;
  }
  return { messages, ownerId: await fetchOwnerId(channel) };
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
    for (const { text, file } of parts) {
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
    const outdated = old.filter(({ message }) => clearedPrefixes.some((prefix) => message.startsWith(prefix)));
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
  const result = await invokeRequest(new GramJs.contacts.ResolveUsername({ username }), { shouldIgnoreErrors: true });
  store = result?.chats.find((chat): chat is GramJs.Channel => (
    chat instanceof GramJs.Channel && Boolean(chat.megagroup)));
  return store;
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

function buildStoreInput({ id, accessHash }: GramJs.Channel) {
  return new GramJs.InputChannel({ channelId: id, accessHash: accessHash! });
}

function buildStorePeer({ id, accessHash }: GramJs.Channel) {
  return new GramJs.InputPeerChannel({ channelId: id, accessHash: accessHash! });
}
