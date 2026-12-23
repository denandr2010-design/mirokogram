import { getAllFeatures, getIsFeatureOn } from './features';
import { getPlugins } from './pluginHost';
import { getSpeedStats, type ScrollRecord } from './speedStats';

export function buildSpeedReport() {
  const { scrolls, stalls, lateLoads } = getSpeedStats();
  const describe = ({ frames, duration, longestGap }: ScrollRecord) => (
    `${Math.round(frames / duration * 1000)}/${Math.round(longestGap)}`
  );
  const features = getAllFeatures().filter(({ type, key }) => type === 'switch' && getIsFeatureOn(key))
    .map(({ key }) => key);
  return [
    `Mirokogram ${APP_VERSION}, ${navigator.userAgent.match(/OS [\d_]+/)?.[0] || navigator.platform}`,
    `Экран ${window.innerWidth}×${window.innerHeight}@${window.devicePixelRatio}`,
    `Прокрутка, кадров в секунду/худшая пауза: ${scrolls.map(describe).join(' ') || 'не было'}`,
    `Зависания, мс: ${stalls.join(' ') || 'не было'}`,
    `Фото, о которых Safari не сообщил: ${lateLoads}`,
    `Элементов на странице: ${document.querySelectorAll('*').length}`,
    `Плагины: ${getPlugins().filter(({ isEnabled }) => isEnabled).map(({ id }) => id).join(', ') || 'нет'}`,
    `Включено: ${features.join(', ')}`,
  ].join('\n');
}
