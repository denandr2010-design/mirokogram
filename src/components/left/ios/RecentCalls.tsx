import {
  memo, useEffect, useState,
} from '../../../lib/teact/teact';
import { getActions, getGlobal } from '../../../global';

import type { PluginTlObject } from '../../../api/types';

import { getUserFullName } from '../../../global/helpers';
import { selectUser } from '../../../global/selectors';
import buildClassName from '../../../util/buildClassName';
import { formatDateTime } from '../../../util/localization/dateFormat';
import { invokeRawRequest } from '../../../plugins/pluginHost';

import useHistoryBack from '../../../hooks/useHistoryBack';
import useLang from '../../../hooks/useLang';

import Avatar from '../../common/Avatar';
import Icon from '../../common/icons/Icon';
import Loading from '../../ui/Loading';

import styles from './RecentCalls.module.scss';

type OwnProps = {
  isActive?: boolean;
  onReset: () => void;
};

type RecentCall = {
  id: number;
  userId: string;
  date: number;
  isOutgoing: boolean;
  isMissed: boolean;
  isVideo: boolean;
  duration: number;
};

const CALLS_LIMIT = 60;

const RecentCalls = ({ isActive, onReset }: OwnProps) => {
  const { openChat, requestMasterAndRequestCall } = getActions();

  const lang = useLang();
  const [calls, setCalls] = useState<RecentCall[]>();
  const [error, setError] = useState<string>();
  const [isMissedOnly, setIsMissedOnly] = useState(false);

  useHistoryBack({
    isActive,
    onBack: onReset,
  });

  useEffect(() => {
    if (!isActive) return;
    void fetchRecentCalls().then((result) => {
      setCalls(result);
      setError(undefined);
    }, () => setError('Не получилось загрузить звонки'));
  }, [isActive]);

  const shownCalls = calls?.filter(({ isMissed }) => !isMissedOnly || isMissed);

  return (
    <div className={buildClassName(styles.root, 'custom-scroll')}>
      <div className={styles.header}>
        <div className={styles.segments}>
          {[false, true].map((isMissed) => (
            <button
              key={String(isMissed)}
              type="button"
              className={buildClassName(styles.segment, isMissedOnly === isMissed && styles.selected)}
              onClick={() => setIsMissedOnly(isMissed)}
            >
              {isMissed ? 'Пропущенные' : 'Все'}
            </button>
          ))}
        </div>
      </div>
      {!shownCalls && !error && <Loading />}
      {error && !calls && <div className={styles.empty}>{error}</div>}
      {shownCalls && !shownCalls.length && <div className={styles.empty}>Звонков пока нет</div>}
      {shownCalls?.map((call) => {
        const user = selectUser(getGlobal(), call.userId);
        const date = new Date(call.date * 1000);
        const isToday = date.toDateString() === new Date().toDateString();
        return (
          <div key={call.id} className={styles.row}>
            <button type="button" className={styles.info} onClick={() => openChat({ id: call.userId })}>
              <Avatar peer={user} size="medium" />
              <span className={styles.text}>
                <span className={buildClassName(styles.name, call.isMissed && styles.missed)}>
                  {user ? getUserFullName(lang, user) : call.userId}
                </span>
                <span className={styles.subtitle}>{buildSubtitle(call)}</span>
              </span>
              <span className={styles.date}>
                {formatDateTime(lang, date, isToday ? { time: 'short' } : { date: 'short' })}
              </span>
            </button>
            <button
              type="button"
              className={styles.callButton}
              aria-label="Позвонить"
              onClick={() => requestMasterAndRequestCall({ userId: call.userId, isVideo: call.isVideo || undefined })}
            >
              <Icon name={call.isVideo ? 'video-outlined' : 'phone'} />
            </button>
          </div>
        );
      })}
    </div>
  );
};

function buildSubtitle({ isMissed, isOutgoing, duration }: RecentCall) {
  if (isMissed) return isOutgoing ? 'Отменённый' : 'Пропущенный';
  const time = duration >= 60 ? `${Math.floor(duration / 60)} мин` : `${duration} сек`;
  return `${isOutgoing ? 'Исходящий' : 'Входящий'} (${time})`;
}

async function fetchRecentCalls(): Promise<RecentCall[]> {
  const response = await invokeRawRequest({
    _: 'TL_messages_search',
    peer: { _: 'TL_inputPeerEmpty' },
    q: '',
    filter: { _: 'TL_inputMessagesFilterPhoneCalls' },
    limit: CALLS_LIMIT,
  });

  return (response.messages as PluginTlObject[]).flatMap((message) => {
    const action = message.action as PluginTlObject | undefined;
    const { user_id: userId } = message.peer_id as { user_id?: number };
    if (action?._ !== 'TL_messageActionPhoneCall' || !userId) return [];
    const reason = (action.reason as PluginTlObject | undefined)?._;
    return [{
      id: message.id as number,
      userId: String(userId),
      date: message.date as number,
      isOutgoing: Boolean(message.out),
      isMissed: reason === 'TL_phoneCallDiscardReasonMissed' || (!action.duration && !message.out),
      isVideo: Boolean(action.video),
      duration: Number(action.duration || 0),
    }];
  });
}

export default memo(RecentCalls);
