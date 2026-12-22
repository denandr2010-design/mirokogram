import { createSignal } from '../util/signals';

export type AiChatRequest = { quote?: string };

const [getAiChatRequest, setAiChatRequest] = createSignal<AiChatRequest | undefined>();

export { getAiChatRequest };

export function openAiChat(quote?: string) {
  setAiChatRequest({ quote });
}

export function closeAiChat() {
  setAiChatRequest(undefined);
}
