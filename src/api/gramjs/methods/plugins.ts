import { RPCError } from '../../../lib/gramjs/errors';

import type { Api as GramJs } from '../../../lib/gramjs';
import type { PluginTlObject } from '../../types';

import {
  buildTlObject, getPluginEntities, serializeTl, setPluginHookNames, togglePluginUpdates, type VirtualClassStatic,
} from '../pluginBridge';
import { invokeRequest } from './client';

const ALLOWED_NAMESPACES = new Set([
  'messages', 'channels', 'users', 'contacts', 'stories', 'photos', 'folders', 'stats', 'langpack',
]);
const ALLOWED_REQUESTS = new Set([
  'account.UpdateStatus', 'account.UpdateProfile', 'account.UpdateEmojiStatus', 'account.GetNotifySettings',
  'account.UpdateNotifySettings', 'account.GetSavedMusicIds', 'account.CheckUsername',
  'help.GetConfig', 'help.GetAppConfig', 'help.GetNearestDc', 'help.GetPremiumPromo',
]);
// Requests that hand out access to the account, its chats or its money stay out of plugins' reach
const FORBIDDEN_REQUESTS = new Set([
  'messages.AcceptUrlAuth', 'messages.RequestUrlAuth', 'messages.RequestWebView', 'messages.RequestSimpleWebView',
  'messages.RequestAppWebView', 'messages.RequestMainWebView', 'messages.ProlongWebView',
  'messages.SendWebViewData', 'messages.SendBotRequestedPeer', 'messages.AcceptEncryption',
  'messages.RequestEncryption', 'messages.SendPaidReaction', 'messages.DeletePhoneCallHistory',
  'channels.EditCreator', 'channels.DeleteChannel', 'contacts.ExportContactToken', 'contacts.ResetSaved',
]);

export function setPluginHooks({ names }: { names: string[] }) {
  setPluginHookNames(names);
  return Promise.resolve(true);
}

export function setPluginUpdatesEnabled({ isEnabled }: { isEnabled: boolean }) {
  togglePluginUpdates(isEnabled);
  return Promise.resolve(isEnabled ? getPluginEntities() : undefined);
}

export async function invokePluginRequest({ request }: { request: PluginTlObject }) {
  try {
    const tlRequest = buildTlObject(request);
    const { className, classType } = tlRequest as unknown as VirtualClassStatic;
    if (classType !== 'request') return { error: `${request._}: not a request` };
    if (!getIsRequestAllowed(className)) return { error: 'PLUGIN_METHOD_FORBIDDEN' };

    const result = await invokeRequest(tlRequest as GramJs.AnyRequest, {
      shouldThrow: true,
    });
    return { result: serializeTl(result) };
  } catch (err: unknown) {
    return { error: err instanceof RPCError ? err.errorMessage : String((err as Error)?.message || err) };
  }
}

function getIsRequestAllowed(className: string) {
  if (FORBIDDEN_REQUESTS.has(className)) return false;
  return ALLOWED_REQUESTS.has(className) || ALLOWED_NAMESPACES.has(className.split('.')[0]);
}
