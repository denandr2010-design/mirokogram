import type { PluginCommandHint } from './pluginHost';

// Answers for a message that ends with `=`: `2+2*3=`, `10 км=`, `5 ft в м=`, `100 usd в eur=`, `15:00 мск в токио=`

type Unit = { group: string; label: string; factor: number; shift?: number; names: string[] };

const MAX_LENGTH = 60;
const RATES_URL = 'https://open.er-api.com/v6/latest/USD';
const RATES_TTL = 3 * 60 * 60 * 1000;
const DEFAULT_CURRENCIES = ['RUB', 'EUR', 'USD'];

const UNITS: Unit[] = [
  { group: 'length', label: 'мм', factor: 0.001, names: ['мм', 'mm'] },
  { group: 'length', label: 'см', factor: 0.01, names: ['см', 'cm'] },
  { group: 'length', label: 'м', factor: 1, names: ['м', 'm', 'метр', 'метра', 'метров'] },
  { group: 'length', label: 'км', factor: 1000, names: ['км', 'km', 'километр', 'километра', 'километров'] },
  { group: 'length', label: 'дюйм.', factor: 0.0254, names: ['дюйм', 'дюйма', 'дюймов', 'дюймы', 'in', 'inch', '"'] },
  { group: 'length', label: 'фут.', factor: 0.3048, names: ['фут', 'фута', 'футов', 'футы', 'ft'] },
  { group: 'length', label: 'миль', factor: 1609.344, names: ['миля', 'мили', 'миль', 'mi', 'mile', 'miles'] },
  { group: 'mass', label: 'г', factor: 0.001, names: ['г', 'гр', 'g', 'грамм', 'граммов'] },
  { group: 'mass', label: 'кг', factor: 1, names: ['кг', 'kg', 'килограмм', 'килограммов'] },
  { group: 'mass', label: 'т', factor: 1000, names: ['т', 'тонна', 'тонны', 'тонн'] },
  { group: 'mass', label: 'фунт.', factor: 0.45359237, names: ['фунт', 'фунта', 'фунтов', 'фунты', 'lb', 'lbs'] },
  { group: 'mass', label: 'унц.', factor: 0.028349523125, names: ['унция', 'унции', 'унций', 'oz'] },
  { group: 'volume', label: 'мл', factor: 0.001, names: ['мл', 'ml'] },
  { group: 'volume', label: 'л', factor: 1, names: ['л', 'l', 'литр', 'литра', 'литров'] },
  { group: 'volume', label: 'галл.', factor: 3.785411784, names: ['галлон', 'галлона', 'галлонов', 'gal'] },
  { group: 'speed', label: 'км/ч', factor: 1, names: ['км/ч', 'kmh', 'km/h'] },
  { group: 'speed', label: 'м/с', factor: 3.6, names: ['м/с', 'm/s'] },
  { group: 'speed', label: 'миль/ч', factor: 1.609344, names: ['миль/ч', 'mph'] },
  { group: 'data', label: 'КБ', factor: 1, names: ['кб', 'kb'] },
  { group: 'data', label: 'МБ', factor: 1024, names: ['мб', 'mb'] },
  { group: 'data', label: 'ГБ', factor: 1024 ** 2, names: ['гб', 'gb'] },
  { group: 'data', label: 'ТБ', factor: 1024 ** 3, names: ['тб', 'tb'] },
  { group: 'temperature', label: '°C', factor: 1, shift: 0, names: ['c', 'с', '°c', '°с', 'цельсий', 'цельсия'] },
  {
    group: 'temperature', label: '°F', factor: 5 / 9, shift: -32, names: ['f', '°f', 'фаренгейт', 'фаренгейта'],
  },
];

// What to show when the target is left out
const COUNTERPARTS: Record<string, string[]> = {
  мм: ['см', 'дюйм.'], см: ['м', 'дюйм.'], м: ['км', 'фут.'], км: ['м', 'миль'], 'дюйм.': ['см'], 'фут.': ['м'],
  миль: ['км'], г: ['кг', 'унц.'], кг: ['г', 'фунт.'], т: ['кг'], 'фунт.': ['кг'], 'унц.': ['г'], мл: ['л'],
  л: ['мл', 'галл.'], 'галл.': ['л'], 'км/ч': ['м/с', 'миль/ч'], 'м/с': ['км/ч'], 'миль/ч': ['км/ч'], КБ: ['МБ'],
  МБ: ['КБ', 'ГБ'], ГБ: ['МБ', 'ТБ'], ТБ: ['ГБ'], '°C': ['°F'], '°F': ['°C'],
};

const CURRENCY_NAMES: Record<string, string> = {
  '₽': 'RUB', р: 'RUB', руб: 'RUB', рубль: 'RUB', рубля: 'RUB', рублей: 'RUB', рубли: 'RUB', рублях: 'RUB',
  $: 'USD', доллар: 'USD', доллара: 'USD', долларов: 'USD', доллары: 'USD', долларах: 'USD', баксов: 'USD',
  '€': 'EUR', евро: 'EUR', '£': 'GBP', '¥': 'JPY', иен: 'JPY', юань: 'CNY', юаня: 'CNY', юаней: 'CNY', юани: 'CNY',
  '₴': 'UAH', гривна: 'UAH', гривны: 'UAH', гривен: 'UAH', '₸': 'KZT', тенге: 'KZT', злотых: 'PLN', лир: 'TRY',
};

const TIME_ZONES: Record<string, string> = {
  мск: 'Europe/Moscow', москва: 'Europe/Moscow', питер: 'Europe/Moscow', калининград: 'Europe/Kaliningrad',
  самара: 'Europe/Samara', екб: 'Asia/Yekaterinburg', екатеринбург: 'Asia/Yekaterinburg', омск: 'Asia/Omsk',
  новосибирск: 'Asia/Novosibirsk', красноярск: 'Asia/Krasnoyarsk', иркутск: 'Asia/Irkutsk', якутск: 'Asia/Yakutsk',
  владивосток: 'Asia/Vladivostok', камчатка: 'Asia/Kamchatka', киев: 'Europe/Kyiv', минск: 'Europe/Minsk',
  алматы: 'Asia/Almaty', ташкент: 'Asia/Tashkent', тбилиси: 'Asia/Tbilisi', ереван: 'Asia/Yerevan', баку: 'Asia/Baku',
  берлин: 'Europe/Berlin', германия: 'Europe/Berlin', париж: 'Europe/Paris', варшава: 'Europe/Warsaw',
  лондон: 'Europe/London', стамбул: 'Europe/Istanbul', дубай: 'Asia/Dubai', бангкок: 'Asia/Bangkok',
  пекин: 'Asia/Shanghai', сеул: 'Asia/Seoul', токио: 'Asia/Tokyo', 'нью-йорк': 'America/New_York',
  чикаго: 'America/Chicago', 'лос-анджелес': 'America/Los_Angeles', utc: 'UTC', gmt: 'UTC',
};

let rates: { values: Record<string, number>; time: number } | undefined;

export function getIsSmartQuery(text: string) {
  return text.length <= MAX_LENGTH && /^.*\d.*=$/.test(text) && !text.includes('\n');
}

export async function getSmartHints(text: string): Promise<PluginCommandHint[]> {
  const query = text.slice(0, -1).trim();
  const answers = answerTime(query) || answerUnits(query) || await answerCurrency(query) || answerMath(query);
  if (!answers?.length) return [];
  return [
    ...answers.map((answer) => ({ pluginCommand: answer, description: 'только ответ', isAnswer: true })),
    ...answers.map((answer) => ({ pluginCommand: `${query} = ${answer}`, description: 'целиком', isAnswer: true })),
  ];
}

function answerMath(query: string) {
  try {
    const value = evaluate(query);
    return Number.isFinite(value) && !/^[\d\s.,]+$/.test(query) ? [formatNumber(value)] : undefined;
  } catch {
    return undefined;
  }
}

function answerUnits(query: string) {
  const parsed = parseConversion(query);
  const from = parsed && findUnit(parsed.from);
  if (!from) return undefined;

  const target = parsed.to ? findUnit(parsed.to) : undefined;
  if (parsed.to && target?.group !== from.group) return undefined;
  const targets = target ? [target] : COUNTERPARTS[from.label].map((label) => (
    UNITS.find((unit) => unit.label === label)!
  ));
  const base = (parsed.amount + (from.shift || 0)) * from.factor;
  return targets.map((unit) => `${formatNumber(base / unit.factor - (unit.shift || 0))} ${unit.label}`);
}

async function answerCurrency(query: string) {
  const parsed = parseConversion(query);
  const from = parsed && findCurrency(parsed.from);
  if (!from) return undefined;

  const target = parsed.to ? findCurrency(parsed.to) : undefined;
  if (parsed.to && !target) return undefined;
  const values = await loadRates();
  if (!values?.[from]) return undefined;

  const targets = target ? [target] : DEFAULT_CURRENCIES.filter((code) => code !== from);
  return targets.filter((code) => values[code]).map((code) => (
    `${formatNumber(Math.round(parsed.amount / values[from] * values[code] * 100) / 100)} ${code}`
  ));
}

function answerTime(query: string) {
  const match = query.toLowerCase()
    .match(/^(\d{1,2}):(\d{2})(?:\s+(?:по\s+)?([a-zа-яё-]+))?\s+(?:в|to|in)\s+([a-zа-яё-]+)$/);
  if (!match) return undefined;
  const [, hours, minutes, fromName, toName] = match;
  const from = fromName ? findTimeZone(fromName) : Intl.DateTimeFormat().resolvedOptions().timeZone;
  const to = findTimeZone(toName);
  if (!from || !to || Number(hours) > 23 || Number(minutes) > 59) return undefined;

  const now = new Date();
  const difference = getZoneOffset(now, to) - getZoneOffset(now, from);
  const total = Number(hours) * 60 + Number(minutes) + difference;
  const day = Math.floor(total / 1440);
  const inDay = total - day * 1440;
  const time = `${String(Math.floor(inDay / 60)).padStart(2, '0')}:${String(inDay % 60).padStart(2, '0')}`;
  return [`${time}${day > 0 ? ' следующего дня' : day < 0 ? ' предыдущего дня' : ''}`];
}

function parseConversion(query: string) {
  const match = query.toLowerCase()
    .match(/^([$€£¥₽₴₸]?)\s*(-?\d[\d\s]*(?:[.,]\d+)?)\s*([^\s\d]*)(?:\s+(?:в|to|in)\s+(\S+))?$/);
  if (!match) return undefined;
  const [, prefix, amount, suffix, to] = match;
  const from = suffix || prefix;
  if (!from) return undefined;
  return { amount: Number(amount.replace(/\s/g, '').replace(',', '.')), from, to };
}

function findUnit(name: string) {
  const normalized = name.replace(/\.$/, '');
  return UNITS.find(({ names }) => names.includes(normalized));
}

function findTimeZone(name: string) {
  if (TIME_ZONES[name]) return TIME_ZONES[name];
  const stem = name.replace(/[аеиуыюя]$/, '');
  if (stem.length < 4) return undefined;
  return Object.entries(TIME_ZONES).find(([city]) => city.startsWith(stem))?.[1];
}

function getZoneOffset(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  const zoned = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((zoned - date.getTime()) / 60000);
}

export async function convertCurrency(amount: number, from: string, to: string) {
  const values = await loadRates();
  return values?.[from] && values[to] ? amount / values[from] * values[to] : undefined;
}

export function findCurrency(name: string) {
  const normalized = name.replace(/\.$/, '');
  if (CURRENCY_NAMES[normalized]) return CURRENCY_NAMES[normalized];
  return /^[a-z]{3}$/.test(normalized) ? normalized.toUpperCase() : undefined;
}

async function loadRates() {
  if (rates && Date.now() - rates.time < RATES_TTL) return rates.values;
  try {
    const response = await window.fetch(RATES_URL);
    const json = await response.json() as { rates?: Record<string, number> };
    if (json.rates) rates = { values: json.rates, time: Date.now() };
  } catch {
    // Rates from the previous load are better than none
  }
  return rates?.values;
}

function formatNumber(value: number) {
  const rounded = Number(value.toPrecision(10));
  return rounded.toLocaleString('ru-RU', { maximumFractionDigits: Math.abs(rounded) < 1 ? 8 : 4 });
}

function evaluate(source: string) {
  const text = source.replace(/\s+/g, '').replace(/,/g, '.').replace(/[×хx]/gi, '*').replace(/[÷:]/g, '/')
    .replace(/[−–]/g, '-').replace(/\*\*/g, '^');
  let position = 0;

  function parseSum(): number {
    let value = parseProduct();
    while (text[position] === '+' || text[position] === '-') {
      const isPlus = text[position++] === '+';
      const start = position;
      const right = parseProduct();
      // `200 + 10%` adds a tenth of 200
      const isShare = text[position - 1] === '%' && /^[\d.]+%$/.test(text.slice(start, position));
      const change = isShare ? value * right : right;
      value = isPlus ? value + change : value - change;
    }
    return value;
  }

  function parseProduct(): number {
    let value = parseUnary();
    while (text[position] === '*' || text[position] === '/') {
      const isMultiplication = text[position++] === '*';
      const right = parseUnary();
      value = isMultiplication ? value * right : value / right;
    }
    return value;
  }

  function parseUnary(): number {
    if (text[position] === '-') {
      position++;
      return -parseUnary();
    }
    const base = parsePostfix();
    if (text[position] !== '^') return base;
    position++;
    return base ** parseUnary();
  }

  function parsePostfix(): number {
    let value = parseAtom();
    while (text[position] === '%') {
      position++;
      value /= 100;
    }
    return value;
  }

  function parseAtom(): number {
    if (text[position] === '(') {
      position++;
      const value = parseSum();
      if (text[position++] !== ')') throw new Error('Bracket');
      return value;
    }
    if (text[position] === '√' || text.startsWith('sqrt', position)) {
      position += text[position] === '√' ? 1 : 4;
      return Math.sqrt(parseAtom());
    }
    const match = text.slice(position).match(/^\d+(\.\d+)?/);
    if (!match) throw new Error('Number');
    position += match[0].length;
    return Number(match[0]);
  }

  const result = parseSum();
  if (position !== text.length) throw new Error('Tail');
  return result;
}
