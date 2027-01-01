// @id ghost
// @name Невидимка
// @version 1.0
// @author Mirokogram
// @description Не в сети, без прочтения и без «печатает». Всё включается отдельно в настройках плагина

const STATUSES = ['Как обычно', 'Не в сети', 'Всегда в сети'];

function apply() {
  tg.setPresence({
    status: [undefined, 'offline', 'online'][tg.storage.get('status', 1)],
    noRead: tg.storage.get('noRead', true),
    noTyping: tg.storage.get('noTyping', true),
    noStoryViews: tg.storage.get('noStoryViews', true),
  });
}

tg.settings(() => [
  { type: 'select', key: 'status', text: 'Мой статус', items: STATUSES, default: 1, onChange: apply },
  { type: 'switch', key: 'noRead', text: 'Не отмечать прочитанным', default: true, onChange: apply },
  { type: 'switch', key: 'noTyping', text: 'Не показывать «печатает»', default: true, onChange: apply },
  { type: 'switch', key: 'noStoryViews', text: 'Смотреть истории незаметно', default: true, onChange: apply },
]);

apply();
