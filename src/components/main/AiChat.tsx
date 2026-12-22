import type { ChangeEvent } from 'react';
import {
  memo, useEffect, useRef, useState,
} from '../../lib/teact/teact';
import { getActions } from '../../global';

import { requestMutation } from '../../lib/fasterdom/fasterdom';
import buildClassName from '../../util/buildClassName';
import { copyTextToClipboard } from '../../util/clipboard';
import { type AiMessage, askAi, getIsAiReady } from '../../plugins/ai';
import { closeAiChat, getAiChatRequest } from '../../plugins/aiChat';

import useDerivedState from '../../hooks/useDerivedState';
import useLastCallback from '../../hooks/useLastCallback';

import Button from '../ui/Button';
import Loading from '../ui/Loading';
import Modal from '../ui/Modal';

import styles from './AiChat.module.scss';

const AiChat = () => {
  const request = useDerivedState(getAiChatRequest);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [text, setText] = useState('');
  const [quote, setQuote] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [isLoading, setIsLoading] = useState(false);
  const listRef = useRef<HTMLDivElement>();
  const isOpen = Boolean(request);

  useEffect(() => {
    if (!request) return;
    setQuote(request.quote);
    setError(undefined);
  }, [request]);

  useEffect(() => {
    requestMutation(() => {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    });
  }, [messages, isLoading, error]);

  const handleSend = useLastCallback(async () => {
    const question = text.trim() || (quote ? 'Объясни простыми словами' : '');
    if (!question || isLoading) return;
    const content = quote ? `Сообщение из чата:\n«${quote}»\n\n${question}` : question;
    const history: AiMessage[] = [...messages, { role: 'user', text: content }];
    setMessages(history);
    setText('');
    setQuote(undefined);
    setError(undefined);
    setIsLoading(true);
    try {
      const answer = await askAi(history);
      setMessages([...history, { role: 'assistant', text: answer }]);
    } catch (err) {
      setMessages(messages);
      setText(question);
      setQuote(quote);
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  });

  const handleCopy = useLastCallback((answer: string) => {
    copyTextToClipboard(answer);
    getActions().showNotification({ message: 'Ответ скопирован' });
  });

  const canSend = !isLoading && Boolean(text.trim() || quote);

  return (
    <Modal isOpen={isOpen} title="ИИ-чат" hasCloseButton isSlim onClose={closeAiChat}>
      <div ref={listRef} className={buildClassName(styles.list, 'custom-scroll')}>
        {!messages.length && !error && (
          <div className={styles.note}>
            {getIsAiReady() ? 'Спроси что угодно. После перезагрузки приложения переписка исчезнет.'
              : 'Сначала вставь API-ключ: «Настройки Mirokogram», раздел «ИИ и перевод». '
                + 'Бесплатный ключ Gemini выдают на aistudio.google.com.'}
          </div>
        )}
        {messages.map((message, index) => (
          message.role === 'user' ? (
            <div key={index} className={buildClassName(styles.message, styles.own)}>{message.text}</div>
          ) : (
            <button
              key={index}
              type="button"
              className={styles.message}
              title="Скопировать"
              onClick={() => handleCopy(message.text)}
            >
              {message.text}
            </button>
          )
        ))}
        {isLoading && <div className={styles.loading}><Loading /></div>}
        {error && <div className={styles.error}>{error}</div>}
      </div>
      {quote && <div className={styles.quote}>{quote}</div>}
      <textarea
        className={styles.input}
        dir="auto"
        rows={2}
        value={text}
        placeholder={quote ? 'Что спросить об этом сообщении?' : 'Твой вопрос'}
        onChange={(e: ChangeEvent<HTMLTextAreaElement>) => setText(e.currentTarget.value)}
      />
      <div className="dialog-buttons">
        {Boolean(messages.length) && !isLoading && (
          <Button isText onClick={() => setMessages([])}>Очистить</Button>
        )}
        <Button isText disabled={!canSend} onClick={handleSend}>Спросить</Button>
      </div>
    </Modal>
  );
};

export default memo(AiChat);
