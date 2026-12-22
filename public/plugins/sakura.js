// @id sakura
// @name Тема «Сакура»
// @version 1.0
// @author Mirokogram
// @description Розовые цвета, круглые вкладки и свои иконки. Цвет выбирается в настройках плагина

const ICONS = {
  // Цветок вместо шестерёнки
  'settings-filled': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
    + [0, 72, 144, 216, 288].map((a) => `<ellipse cx="12" cy="6.6" rx="3.4" ry="4.6" transform="rotate(${a} 12 12)"/>`).join('')
    + '</svg>',
  // Сердце вместо самолётика
  send: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
    + '<path d="M12 20.5C5 15.6 2.5 12.4 2.5 8.9A5 5 0 0 1 12 6.6a5 5 0 0 1 9.5 2.3c0 3.5-2.5 6.7-9.5 11.6z"/></svg>',
};
const TONES = [['Сакура', '#ff6fa8'], ['Слива', '#b45cff'], ['Персик', '#ff8a5c']];

function paint() {
  const [, accent] = TONES[tg.storage.get('tone', 0)];
  tg.setLook({
    colors: { accent, ownBubble: accent, ownBubbleText: '#ffffff' },
    darkColors: { background: '#1c1318', secondaryBackground: '#140d11', bubble: '#2b1d24' },
    lightColors: { background: '#fff7fa', secondaryBackground: '#ffeaf2', bubble: '#ffffff' },
    icons: tg.storage.get('icons', true) ? ICONS : {},
    css: '.Chat .Avatar { box-shadow: 0 0 0 2px color-mix(in srgb, var(--color-primary) 45%, transparent); }',
  });
}

tg.settings(() => [
  { type: 'header', text: 'Сакура' },
  { type: 'select', key: 'tone', text: 'Оттенок', items: TONES.map(([name]) => name), default: 0, onChange: paint },
  { type: 'switch', key: 'icons', text: 'Свои иконки', default: true, onChange: paint },
]);

paint();
