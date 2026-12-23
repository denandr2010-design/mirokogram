import { useEffect, useState } from '../../../../lib/teact/teact';

import { getChosenChats, subscribeToChatSelection } from '../../../../plugins/chatSelection';

export default function useChatSelection() {
  const [chosenIds, setChosenIds] = useState(getChosenChats);
  useEffect(() => subscribeToChatSelection(() => setChosenIds(getChosenChats())), []);
  return chosenIds;
}

// A row changes only together with its own mark
export function useIsChatChosen(chatId: string, isDisabled?: boolean) {
  const getState = () => (isDisabled ? undefined : getChosenChats()?.has(chatId));
  const [isChosen, setIsChosen] = useState<boolean | undefined>(getState);
  useEffect(() => {
    if (isDisabled) return undefined;
    setIsChosen(getChosenChats()?.has(chatId));
    return subscribeToChatSelection(() => setIsChosen(getChosenChats()?.has(chatId)));
  }, [chatId, isDisabled]);
  return isChosen;
}
