import type { ActionReturnType } from '../../types';

import { dispatchSentMessage, forwardTlUpdate } from '../../../plugins/pluginHost';
import { addActionHandler } from '../../index';

addActionHandler('apiUpdate', (global, actions, update): ActionReturnType => {
  switch (update['@type']) {
    case 'pluginTlUpdate':
      forwardTlUpdate(update);
      break;
    case 'updateMessageSendSucceeded':
      dispatchSentMessage(update.message);
      break;
  }
});
