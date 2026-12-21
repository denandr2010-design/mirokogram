// @id autocorrect
// @name Автозамена
// @version 1.0
// @author @ksoneq
// @description Заменяет слова в исходящих: .az add спс спасибо, .az del спс, .az list

function getRules() {
  return tg.storage.get('rules', { 'спс': 'спасибо', 'пж': 'пожалуйста', 'мб': 'может быть' });
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

tg.onSend(({ text }) => {
  const rules = getRules();
  let result = text;
  for (const [from, to] of Object.entries(rules)) {
    result = result.replace(new RegExp(`(^|[^\\p{L}])${escapeRegExp(from)}(?=$|[^\\p{L}])`, 'giu'), `$1${to}`);
  }
  return result;
});

tg.command('az', 'автозамена: add / del / list', (args) => {
  const [action, from, ...rest] = args.trim().split(/\s+/);
  const rules = getRules();

  if (action === 'add' && from && rest.length) {
    rules[from.toLowerCase()] = rest.join(' ');
    tg.storage.set('rules', rules);
    tg.toast(`Добавлено: ${from} → ${rest.join(' ')}`);
  } else if (action === 'del' && from) {
    delete rules[from.toLowerCase()];
    tg.storage.set('rules', rules);
    tg.toast(`Удалено: ${from}`);
  } else {
    const list = Object.entries(rules).map(([k, v]) => `${k} → ${v}`).join(', ');
    tg.toast(list || 'Правил нет');
  }
  return undefined;
});
