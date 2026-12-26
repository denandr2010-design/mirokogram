import type { TeactNode } from '../../../lib/teact/teact';
import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import { LeftColumnContent } from '../../../types';

import { selectIsCurrentUserPremium } from '../../../global/selectors';
import { getAreAllChosen, stopChatSelection, toggleAllChats } from '../../../plugins/chatSelection';
import { getIsFeatureOn, getIsPillTabBar } from '../../../plugins/features';
import useFeatures from './useFeatures';

import useChatSelection from '../main/hooks/useChatSelection';

import Icon from '../../common/icons/Icon';
import StoryToggler from '../../story/StoryToggler';
import StatusButton from '../main/StatusButton';

import styles from './IosChatsTitle.module.scss';

type OwnProps = {
  menu: TeactNode;
  status?: string;
};

type StateProps = {
  isPremium?: boolean;
};

const IosChatsTitle = ({ menu, status, isPremium }: OwnProps & StateProps) => {
  const { openLeftColumnContent } = getActions();
  const chosenIds = useChatSelection();
  useFeatures();
  // The other bar has a button of its own
  const isComposeHere = !getIsPillTabBar() || getIsFeatureOn('hideFab');

  if (chosenIds) {
    return (
      <div className={styles.root}>
        <div className={styles.side}>
          <button type="button" className="ios-pill-button" onClick={toggleAllChats}>
            {getAreAllChosen() ? 'Снять' : 'Все'}
          </button>
        </div>
        <div className={styles.center}>
          <span className={styles.title}>{chosenIds.size ? `Выбрано: ${chosenIds.size}` : 'Выбери чаты'}</span>
        </div>
        <div className={styles.side}>
          <button type="button" className="ios-pill-button" onClick={stopChatSelection}>Готово</button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.root}>
      <div className={styles.side}>{menu}</div>
      <div className={styles.center}>
        <StoryToggler canShow />
        <span className={styles.title}>{status || 'Чаты'}</span>
        {isPremium && !status && <StatusButton />}
      </div>
      <div className={styles.side}>
        {isComposeHere && (
          <button
            type="button"
            className={styles.compose}
            aria-label="Написать сообщение"
            onClick={() => openLeftColumnContent({ contentKey: LeftColumnContent.Contacts })}
          >
            <Icon name="edit" />
          </button>
        )}
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({ isPremium: selectIsCurrentUserPremium(global) }),
)(IosChatsTitle));
