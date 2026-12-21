// @id commands
// @name Полезные команды
// @version 1.0
// @author @ksoneq
// @description .calc, .time, .shrug, .mock, .rev, .ping

tg.command('calc', 'посчитать выражение: .calc 2+2*2', (args) => {
  const expr = args.replace(/,/g, '.').replace(/\^/g, '**').trim();
  if (!expr || !/^[\d\s+\-*/().%*]+$/.test(expr)) {
    tg.toast('Только числа и + - * / ^ ( ) %');
    return undefined;
  }
  const result = Function(`"use strict"; return (${expr});`)();
  return `${args.trim()} = ${Number.isFinite(result) ? +result.toFixed(10) : result}`;
});

tg.command('time', 'текущее время', () => {
  return `🕒 ${new Date().toLocaleString('ru-RU')}`;
});

tg.command('shrug', '¯\\_(ツ)_/¯ с текстом', (args) => {
  return `${args ? `${args} ` : ''}¯\\_(ツ)_/¯`;
});

tg.command('mock', 'пРиКоЛьНыЙ тЕкСт', (args) => {
  let i = 0;
  return [...args].map((ch) => (/\p{L}/u.test(ch) ? (i++ % 2 ? ch.toUpperCase() : ch.toLowerCase()) : ch)).join('');
});

tg.command('rev', 'перевернуть текст', (args) => [...args].reverse().join(''));

tg.command('ping', 'проверить, что плагины работают', () => {
  tg.toast('Понг! Плагины работают 🏓');
});
