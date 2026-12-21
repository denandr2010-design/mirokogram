import type { TeactNode } from '../../../lib/teact/teact';
import { memo } from '../../../lib/teact/teact';
import { getActions, withGlobal } from '../../../global';

import { LeftColumnContent } from '../../../types';

import { selectIsCurrentUserPremium } from '../../../global/selectors';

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

  return (
    <div className={styles.root}>
      <div className={styles.side}>{menu}</div>
      <div className={styles.center}>
        <StoryToggler canShow />
        <span className={styles.title}>{status || 'Чаты'}</span>
        {isPremium && !status && <StatusButton />}
      </div>
      <div className={styles.side}>
        <button
          type="button"
          className={styles.compose}
          aria-label="Написать сообщение"
          onClick={() => openLeftColumnContent({ contentKey: LeftColumnContent.Contacts })}
        >
          <Icon name="edit" />
        </button>
      </div>
    </div>
  );
};

export default memo(withGlobal<OwnProps>(
  (global): Complete<StateProps> => ({ isPremium: selectIsCurrentUserPremium(global) }),
)(IosChatsTitle));
