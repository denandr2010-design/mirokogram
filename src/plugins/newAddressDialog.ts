import { IS_ANDROID, IS_MOBILE } from '../util/browser/windowEnvironment';
import { copyTextToClipboard } from '../util/clipboard';
import { exportFeatures } from './features';
import { closeNewAddress, NEW_ADDRESS, openNewAddress, postponeNewAddress } from './newAddress';
import { showPluginDialog } from './pluginHost';

const POSITIVE_BUTTON = -1;
const FIRST_STEP = IS_MOBILE
  ? `Открой новую ссылку в ${IS_ANDROID ? 'Chrome' : 'Safari'} и добавь её на экран «Домой».`
  : 'Открой новую ссылку.';
const MESSAGE = [
  `Mirokogram теперь живёт на ${NEW_ADDRESS}. Старая ссылка тоже работает, переходить не обязательно.`,
  '',
  'Аккаунт и настройки сами не перенесутся:',
  `1. ${FIRST_STEP}`,
  '2. Войди в аккаунт.',
  '3. Зайди в «Настройки Mirokogram → Настройки функций → Загрузить» и вставь настройки. '
  + 'Они скопируются, когда нажмёшь «Открыть».',
  '',
  'Плагины, свои картинки и ключ ИИ добавь заново. Сохранённые удалённые сообщения останутся только здесь.',
].join('\n');

export async function explainNewAddress() {
  const { button } = await showPluginDialog({
    title: 'Новая ссылка', message: MESSAGE, positive: 'Открыть', negative: 'Позже',
  });
  if (button !== POSITIVE_BUTTON) {
    postponeNewAddress();
    return;
  }

  copyTextToClipboard(exportFeatures());
  openNewAddress();
  closeNewAddress();
}
