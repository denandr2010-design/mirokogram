import {
  memo, useEffect, useRef, useState,
} from '../../lib/teact/teact';
import { getActions, getGlobal } from '../../global';

import { requestMutation } from '../../lib/fasterdom/fasterdom';
import { selectDefaultReaction, selectPeer } from '../../global/selectors';
import buildClassName from '../../util/buildClassName';
import buildStyle from '../../util/buildStyle';
import {
  BANNER_FILL_DEFAULT, BANNER_LINES_DEFAULT, BANNER_TIME_DEFAULT, getFeatureNumber, getFeatureText, getIsFeatureOn,
} from '../../plugins/features';
import {
  getBannerAction, getInAppBanner, hideInAppBanner, type InAppBanner as Banner, subscribeToInAppBanner,
} from '../../plugins/inAppBanners';
import { initPushGuard, openAccount } from '../../plugins/pushGuard';
import renderText from '../common/helpers/renderText';

import useForceUpdate from '../../hooks/useForceUpdate';
import useLastCallback from '../../hooks/useLastCallback';

import Avatar from '../common/Avatar';

import styles from './InAppBanner.module.scss';

const CLOSE_DURATION = 260;
const HIDE_DISTANCE = 26;
const TAP_DISTANCE = 8;
const RESISTANCE = 0.25;
const FALLBACK_REACTION = '👍';

const InAppBanner = () => {
  const {
    focusMessage, openChat, markChatMessagesRead, markTopicRead, sendDefaultReaction,
  } = getActions();

  const ref = useRef<HTMLDivElement>();
  const [closingKey, setClosingKey] = useState<string | undefined>();
  const [isHeld, setIsHeld] = useState(false);

  const forceUpdate = useForceUpdate();
  useEffect(() => subscribeToInAppBanner(forceUpdate), [forceUpdate]);
  useEffect(initPushGuard, []);

  const banner = getInAppBanner();
  const key = banner?.key;

  const close = useLastCallback(() => {
    if (!key) return;
    setClosingKey(key);
    window.setTimeout(() => {
      hideInAppBanner(key);
    }, CLOSE_DURATION);
  });

  useEffect(() => {
    if (!key || isHeld) return undefined;
    const timer = window.setTimeout(close, getFeatureNumber('bannersTime', BANNER_TIME_DEFAULT) * 1000);
    return () => window.clearTimeout(timer);
  }, [key, isHeld, close]);

  const isAtBottom = getFeatureText('bannersPlace') === 'bottom';
  const size = getFeatureText('bannersSize');
  const action = getBannerAction();

  const open = useLastCallback(({
    chatId, messageId, threadId, accountSlot,
  }: Banner) => {
    if (accountSlot) {
      openAccount(accountSlot);
    } else if (chatId && messageId) {
      focusMessage({
        chatId, threadId, messageId, shouldReplaceHistory: true,
      });
    } else if (chatId) {
      openChat({ id: chatId, shouldReplaceHistory: true });
    }
  });

  const handleAction = useLastCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    const { chatId, messageId, threadId } = banner!;
    if (action === 'open') open(banner!);
    else if (chatId && action === 'reaction' && messageId) sendDefaultReaction({ chatId, messageId });
    else if (chatId && threadId) markTopicRead({ chatId, topicId: Number(threadId) });
    else if (chatId) markChatMessagesRead({ id: chatId });
    close();
  });

  // Follows a finger away from the screen, and hardly gives in towards its middle
  const startRef = useRef<{ x: number; y: number; dx: number; dy: number } | undefined>();

  const handlePointerDown = useLastCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    startRef.current = {
      x: e.clientX, y: e.clientY, dx: 0, dy: 0,
    };
    setIsHeld(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  });

  const handlePointerMove = useLastCallback((e: React.PointerEvent) => {
    const start = startRef.current;
    if (!start) return;
    start.dx = e.clientX - start.x;
    start.dy = (e.clientY - start.y) * (isAtBottom ? -1 : 1);
    const shift = start.dy < 0 ? start.dy : start.dy * RESISTANCE;
    move(`${start.dx * RESISTANCE}px ${shift * (isAtBottom ? -1 : 1)}px`);
  });

  const handlePointerUp = useLastCallback((e: React.PointerEvent) => {
    const start = startRef.current;
    if (!start) return;
    startRef.current = undefined;
    setIsHeld(false);
    const { dx, dy } = start;
    if (e.type === 'pointercancel') {
      move('');
    } else if (Math.hypot(dx, dy) < TAP_DISTANCE) {
      open(banner!);
      close();
    } else if (dy < -HIDE_DISTANCE || Math.abs(dx) > HIDE_DISTANCE * 3) {
      close();
    } else {
      move('');
    }
  });

  function move(translate: string) {
    requestMutation(() => {
      if (ref.current) ref.current.style.translate = translate;
    });
  }

  if (!banner) return undefined;

  const global = getGlobal();
  const peer = banner.chatId ? selectPeer(global, banner.chatId) : undefined;
  const reaction = action === 'reaction' && banner.chatId ? selectDefaultReaction(global, banner.chatId) : undefined;
  const hasAction = action !== 'none' && Boolean(banner.chatId) && !(action === 'reaction' && !reaction);
  const actionText = action === 'open' ? 'Открыть'
    : action === 'reaction' ? (reaction?.type === 'emoji' ? reaction.emoticon : FALLBACK_REACTION) : 'Прочитать';

  return (
    <div
      key={banner.key}
      className={buildClassName(
        styles.root,
        isAtBottom && styles.bottom,
        size === 'small' && styles.small,
        size === 'large' && styles.large,
        getIsFeatureOn('bannersBlur') && styles.blurred,
        closingKey === banner.key && styles.closing,
      )}
      style={buildStyle(
        `--banner-lines: ${getFeatureNumber('bannersLines', BANNER_LINES_DEFAULT)}`,
        `--banner-fill: ${getFeatureNumber('bannersFill', BANNER_FILL_DEFAULT)}%`,
      )}
    >
      <div
        ref={ref}
        className={styles.card}
        role="alert"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        {peer && <Avatar peer={peer} size="medium" className={styles.avatar} />}
        <div className={styles.text}>
          <div className={buildClassName(styles.title, 'fullName')} dir="auto">
            {renderText(banner.title)}
            {banner.topicTitle && getIsFeatureOn('bannersTopic') && (
              <span className={styles.topic}>{renderText(banner.topicTitle)}</span>
            )}
          </div>
          <div className={buildClassName(styles.body, 'last-message')} dir="auto">{renderText(banner.body)}</div>
        </div>
        {hasAction && (
          <button
            type="button"
            className={buildClassName(styles.action, action === 'reaction' && styles.reaction)}
            onClick={handleAction}
          >
            {renderText(actionText)}
          </button>
        )}
      </div>
    </div>
  );
};

export default memo(InAppBanner);
