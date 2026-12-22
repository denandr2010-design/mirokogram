import { findCurrency } from './smartInput';

export type MoneyPart = { text: string; amount: number; currency: string };

const SCALE = '(?:тыс|млн|млрд|трлн|k|к)(?![\\p{L}])\\.?';
const NUMBER = '\\d+(?:[ \\u00a0]\\d{3})*(?:[.,]\\d+)*';
const SIGNS = '[$€£¥₽₴₸]';
const WORDS = 'доллар(?:ов|а|ы)?|баксов|евро|руб(?:л(?:ей|я|ь|и))?|гри?ве?н(?:ы|а)?'
  + '|тенге|юан(?:ей|я|ь)|usd|eur|rub|uah|kzt|gbp';
const MONEY_REGEX = new RegExp(
  `${SIGNS}\\s?(${NUMBER})(?:\\s?(${SCALE}))?|`
  + `(${NUMBER})(?:\\s?(${SCALE}))?\\s?(${SIGNS}|(?:${WORDS})(?![\\p{L}]))`, 'giu',
);
const SCALES: Record<string, number> = {
  тыс: 1e3, k: 1e3, к: 1e3, млн: 1e6, млрд: 1e9, трлн: 1e12,
};

export function splitMoney(text: string): (string | MoneyPart)[] {
  const parts: (string | MoneyPart)[] = [];
  let lastIndex = 0;
  for (const match of text.matchAll(MONEY_REGEX)) {
    const [whole, amountAfterSign, scaleAfterSign, amountBefore, scaleBefore, unit] = match;
    const currency = findCurrency((unit || whole[0]).toLowerCase());
    const amount = parseAmount(amountAfterSign || amountBefore);
    const scale = SCALES[(scaleAfterSign || scaleBefore || '').toLowerCase().replace('.', '')] || 1;
    if (!currency || !Number.isFinite(amount)) continue;
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    parts.push({ text: whole, amount: amount * scale, currency });
    lastIndex = match.index + whole.length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

// `1,234,567.89`, `1.234.567` and `1 234,5` are all in use
function parseAmount(source: string) {
  const text = source.replace(/[\s\u00a0]/g, '');
  const groups = text.split(/[.,]/);
  if (groups.length === 1) return Number(text);
  const last = groups.pop()!;
  const isFraction = last.length !== 3 || (groups.length === 1 && groups[0] === '0');
  return isFraction ? Number(`${groups.join('')}.${last}`) : Number(groups.join('') + last);
}
