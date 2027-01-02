import type { IconName } from '../types/icons';

import { requestMeasure, requestMutation } from '../lib/fasterdom/fasterdom';
import { IS_ANDROID, IS_MOBILE } from '../util/browser/windowEnvironment';
import { omitUndefined } from '../util/iteratees';
import { IS_NATIVE_APP } from './nativeApp/bridge';
import { applyWeather, type RainPower, type StormPace, type Weather } from './weather/weather';
import { buildAccentRule } from './accent';
import { initCalmScroll } from './calmScroll';
import { applyIconSet, ICON_SET_OPTIONS } from './iconSets';
import { initIosViewport } from './iosViewport';
import { buildLayoutStyles, LAYOUT_ITEMS, type LayoutKey, readLayout, writeLayout } from './layoutItems';
import { loadOwnFont } from './ownFont';
import {
  getIsPowerSaving, initPowerSaving, type PowerSavingMode, setPowerSavingMode, subscribeToPowerSaving,
} from './powerSaving';
import { initShakeUndo } from './shakeUndo';
import { initSpeedReport } from './speedStats';

// Optional extras in the spirit of exteraGram and other mods. They live in this browser and are off by default,
// except for the iPhone look on iPhones.

const GLASS_FILL_DEFAULT = 60;
const GLASS_BLUR_DEFAULT = 3;
const SPEED_DEFAULT = 100;
export const BANNER_TIME_DEFAULT = 4;
export const BANNER_LINES_DEFAULT = 2;
export const BANNER_FILL_DEFAULT = 25;
export const PILL_FILL_DEFAULT = 60;
export const WALLPAPER_DIM_DEFAULT = 20;
export const OWN_FONT = 'MirokogramFont';
export const OWN_FONTS = [OWN_FONT, ...Array.from({ length: 9 }, (_, index) => `${OWN_FONT}${index + 2}`)];

export type FeatureValue = boolean | number | string;

type Options = [value: string, label: string][];

type FeatureBase = {
  key: string;
  title: string;
  description?: string;
};

export type Feature = FeatureBase & (
  { type: 'switch' }
  | { type: 'select'; options: Options; colors?: 'one' | 'several' }
  | { type: 'slider'; min: number; max: number; step: number; defaultValue: number; unit: string }
  | { type: 'order'; key: LayoutKey }
  | { type: 'text'; placeholder: string; isLine?: true; isSecret?: true }
);

export type FeaturePageKey = 'look' | 'fonts' | 'list' | 'chats' | 'menu' | 'send' | 'ai' | 'privacy'
  | 'motion' | 'profile' | 'folders' | 'messages' | 'banners' | 'android';

export type FeaturePageGroup = 'design' | 'chatting' | 'system';

export type FeaturePage = {
  group: FeaturePageGroup;
  key: FeaturePageKey;
  title: string;
  subtitle: string;
  icon: IconName;
  color: 'blue' | 'gray' | 'green' | 'orange' | 'pink' | 'purple' | 'red';
};

export type ProfileTab = 'back' | 'avatar' | 'name' | 'blocks' | 'share';

export type FeatureSection = {
  page: FeaturePageKey;
  tab?: ProfileTab;
  title: string;
  features: Feature[];
};

const RAIN_SLANT_DEFAULT = 14;
export const SYSTEM_ACCENT = window.mgApp?.accent;
const NAME_FONT_OPTIONS: Options = [
  ['', 'Как у всех'], ['yeseva', 'Засечки'], ['playfair', 'Журнал'], ['lobster', 'Лобстер'], ['pacifico', 'Пляж'],
  ['marck', 'Перо'], ['caveat', 'От руки'], ['neucha', 'Маркер'], ['comfortaa', 'Круглый'], ['unbounded', 'Широкий'],
  ['russo', 'Спорт'], ['pixel', 'Пиксели'],
];
export const GLOW_OPTIONS: Options = [
  ['', 'Нет'], ['auto', 'Под цвет имени'], ['white', 'Белое'], ['pink', 'Розовое'], ['red', 'Красное'],
  ['orange', 'Оранжевое'], ['gold', 'Золотое'], ['green', 'Зелёное'], ['blue', 'Синее'], ['purple', 'Фиолетовое'],
  ['black', 'Тень'],
];

export const GRADIENT_OPTIONS: Options = [
  ['', 'Нет'], ['sunset', 'Закат'], ['ocean', 'Океан'], ['neon', 'Неон'], ['forest', 'Лес'], ['space', 'Космос'],
  ['gold', 'Золото'], ['rainbow', 'Радуга'], ['mono', 'Металл'], ['fire', 'Огонь'], ['ice', 'Лёд'],
  ['candy', 'Конфета'], ['toxic', 'Кислота'], ['blood', 'Кровь'], ['aurora', 'Сияние'], ['peach', 'Персик'],
  ['night', 'Ночь'], ['black', 'Чёрный'],
];
const COLOR_OPTIONS: Options = [
  ['', 'Как в теме'], ['white', 'Белый'], ['pink', 'Розовый'], ['red', 'Красный'], ['orange', 'Оранжевый'],
  ['gold', 'Золотой'], ['green', 'Зелёный'], ['blue', 'Синий'], ['purple', 'Фиолетовый'], ['black', 'Чёрный'],
];
export const AVATAR_SHAPE_OPTIONS: Options = [
  ['', 'Как у всех'], ['squircle', 'Скруглённый квадрат'], ['hexagon', 'Шестиугольник'],
  ['octagon', 'Восьмиугольник'], ['diamond', 'Ромб'], ['star', 'Звезда'], ['shield', 'Щит'],
];
export const RING_STYLE_OPTIONS: Options = [
  ['', 'Сплошная'], ['neon', 'Неон'], ['pulse', 'Дышащий неон'], ['double', 'Двойная'], ['dashed', 'Пунктир'],
  ['dots', 'Точки'],
];

export const FEATURE_PAGES: FeaturePage[] = [
  {
    key: 'look',
    group: 'design',
    title: 'Оформление',
    subtitle: 'Цвета, погода, иконки, стекло, свой CSS',
    icon: 'brush',
    color: 'purple',
  },
  {
    key: 'fonts',
    group: 'design',
    title: 'Шрифты',
    subtitle: 'Готовые и свой файл',
    icon: 'text',
    color: 'orange',
  },
  {
    key: 'profile',
    group: 'design',
    title: 'Мой профиль',
    subtitle: 'Баннер, фон, аватарка, имя, свои блоки',
    icon: 'user',
    color: 'green',
  },
  {
    key: 'list',
    group: 'design',
    title: 'Список чатов',
    subtitle: 'Строки, значки, порядок вкладок',
    icon: 'chat-badge',
    color: 'blue',
  },
  {
    key: 'folders',
    group: 'design',
    title: 'Папки',
    subtitle: 'Создать, изменить, вид вкладок',
    icon: 'folder-filled',
    color: 'orange',
  },
  {
    key: 'motion',
    group: 'design',
    title: 'Анимации и скорость',
    subtitle: 'Плавность, стикеры, автовоспроизведение',
    icon: 'animations-filled',
    color: 'pink',
  },
  {
    key: 'chats',
    group: 'chatting',
    title: 'Чаты',
    subtitle: 'Кнопки в шапке, двойной тап, реакции',
    icon: 'comments',
    color: 'green',
  },
  {
    key: 'banners',
    group: 'chatting',
    title: 'Сообщения поверх чатов',
    subtitle: 'Баннер сверху, пока приложение открыто',
    icon: 'notifications-filled',
    color: 'red',
  },
  {
    key: 'messages',
    group: 'chatting',
    title: 'Удалённые и скрытые',
    subtitle: 'Призрак, метка, история правок, фильтры',
    icon: 'eye-crossed',
    color: 'red',
  },
  {
    key: 'menu',
    group: 'chatting',
    title: 'Меню сообщения',
    subtitle: 'Вид, порядок, свои и лишние пункты',
    icon: 'more',
    color: 'pink',
  },
  {
    key: 'send',
    group: 'chatting',
    title: 'Отправка и ввод',
    subtitle: 'Место кнопок, автозамены, подпись',
    icon: 'send',
    color: 'blue',
  },
  {
    key: 'ai',
    group: 'chatting',
    title: 'ИИ и перевод',
    subtitle: 'Свой ключ, чат, язык перевода',
    icon: 'ai',
    color: 'purple',
  },
  {
    key: 'privacy',
    group: 'system',
    title: 'Экран и приватность',
    subtitle: 'Режим стримера, номера, ссылки',
    icon: 'lock',
    color: 'gray',
  },
  ...(IS_NATIVE_APP ? [{
    key: 'android',
    group: 'system',
    title: 'Приложение для Android',
    subtitle: 'Фон, уведомления, батарея, обновления',
    icon: 'device-android',
    color: 'green',
  } satisfies FeaturePage] : []),
];

export const FEATURE_SECTIONS: FeatureSection[] = [{
  page: 'banners',
  title: 'О каких сообщениях',
  features: [
    {
      key: 'inAppBanners',
      type: 'switch',
      title: 'Баннер с новым сообщением',
      description: 'Нажми на него, чтобы открыть чат, смахни, чтобы убрать',
    },
    { key: 'bannersAll', type: 'switch', title: 'Обо всех', description: 'Даже из чатов без звука' },
    { key: 'bannersUnmuted', type: 'switch', title: 'Из чатов со звуком' },
    { key: 'bannersMentions', type: 'switch', title: 'Упоминания и ответы мне' },
    { key: 'bannersAllPrivate', type: 'switch', title: 'Все личные', description: 'Даже если чат без звука' },
    { key: 'bannersArchive', type: 'switch', title: 'Всё из архива' },
  ],
}, {
  page: 'banners',
  title: 'Из каких чатов',
  features: [
    { key: 'bannersUsers', type: 'switch', title: 'Личные чаты' },
    { key: 'bannersGroups', type: 'switch', title: 'Группы' },
    { key: 'bannersChannels', type: 'switch', title: 'Каналы' },
    { key: 'bannersBots', type: 'switch', title: 'Боты' },
  ],
}, {
  page: 'banners',
  title: 'Вид',
  features: [
    {
      key: 'bannersPlace', type: 'select', title: 'Где показывать', options: [['', 'Сверху'], ['bottom', 'Снизу']],
    },
    {
      key: 'bannersSize',
      type: 'select',
      title: 'Размер',
      options: [['', 'Обычный'], ['small', 'Мелкий'], ['large', 'Крупный']],
    },
    {
      key: 'bannersFill', type: 'slider', title: 'Плотность стекла',
      min: 0, max: 100, step: 5, defaultValue: BANNER_FILL_DEFAULT, unit: '%',
    },
    {
      key: 'bannersTime', type: 'slider', title: 'Сколько висит',
      min: 1, max: 10, step: 0.5, defaultValue: BANNER_TIME_DEFAULT, unit: ' с',
    },
    {
      key: 'bannersLines', type: 'slider', title: 'Строк текста',
      min: 1, max: 5, step: 1, defaultValue: BANNER_LINES_DEFAULT, unit: '',
    },
    {
      key: 'bannersAction',
      type: 'select',
      title: 'Кнопка',
      options: [['', 'Прочитать'], ['reaction', 'Реакция'], ['open', 'Открыть'], ['none', 'Без кнопки']],
    },
    { key: 'bannersTopic', type: 'switch', title: 'Название темы в группах с темами' },
    { key: 'bannersBlur', type: 'switch', title: 'Появляться из размытия' },
  ],
}, {
  page: 'banners',
  title: 'Поведение',
  features: [
    {
      key: 'silentWhileOpen',
      type: 'switch',
      title: 'Без системных уведомлений',
      description: 'Пока приложение на экране, хватает баннера',
    },
    {
      key: 'bannersOneAccount',
      type: 'switch',
      title: 'Только текущий аккаунт',
      description: 'О сообщениях других твоих аккаунтов не напоминать',
    },
    // Safari has no vibration
    ...(IS_ANDROID ? [
      { key: 'bannersVibration', type: 'switch', title: 'Вибрация' },
      {
        key: 'bannersVibrationPower',
        type: 'select',
        title: 'Сила вибрации',
        options: [['', 'Слабая'], ['medium', 'Средняя'], ['strong', 'Сильная']],
      },
    ] satisfies Feature[] : []),
  ],
}, {
  page: 'look',
  title: 'Живые обои',
  features: [
    {
      key: 'liveWallpaper', type: 'switch', title: 'Показывать живые обои', description: 'Во всех чатах сразу',
    },
    {
      key: 'liveWallpaperDim', type: 'slider', title: 'Затемнение видео',
      min: 0, max: 80, step: 5, defaultValue: WALLPAPER_DIM_DEFAULT, unit: '%',
    },
  ],
}, {
  page: 'look',
  title: 'Оформление',
  features: [
    {
      key: 'iosUi',
      type: 'switch',
      title: 'Интерфейс как на iPhone',
      description: 'Нижняя панель, стеклянные кнопки и карточки. На узком экране',
    },
    {
      key: 'amoled', type: 'switch', title: 'Чёрная тема AMOLED', description: 'Чистый чёрный фон в тёмной теме',
    },
    {
      key: 'chatShade',
      type: 'switch',
      title: 'Затемнение и размытие краёв чата',
      description: 'Под часами и под полем ввода',
    },
    {
      key: 'accent',
      type: 'select',
      title: 'Цвет акцента',
      options: [
        ['', 'Как в теме'], ['#ff9500', 'Оранжевый'], ['#ff3b30', 'Красный'], ['#ff2d78', 'Розовый'],
        ['#af52de', 'Фиолетовый'], ['#5856d6', 'Индиго'], ['#007aff', 'Синий'], ['#00b8d4', 'Бирюзовый'],
        ['#34c759', 'Зелёный'], ['#c9a227', 'Золотой'],
        ...(SYSTEM_ACCENT ? [['system', 'Из обоев телефона'] satisfies Options[number]] : []),
      ],
    },
    { key: 'iconSet', type: 'select', title: 'Иконки', options: ICON_SET_OPTIONS },
    {
      key: 'avatarRadius',
      type: 'slider',
      title: 'Скругление аватарок',
      min: 0,
      max: 50,
      step: 1,
      defaultValue: 50,
      unit: '%',
    },
    {
      key: 'bubbleRadius',
      type: 'slider',
      title: 'Скругление сообщений',
      min: 0,
      max: 24,
      step: 1,
      defaultValue: 15,
      unit: 'px',
    },
    { key: 'noTails', type: 'switch', title: 'Убрать хвостики у сообщений' },
    { key: 'wideMessages', type: 'switch', title: 'Широкие сообщения' },
    { key: 'plainWallpaper', type: 'switch', title: 'Однотонный фон чата' },
    {
      key: 'glassFill', type: 'slider', title: 'Плотность стекла',
      min: 10, max: 100, step: 5, defaultValue: GLASS_FILL_DEFAULT, unit: '%',
    },
    {
      key: 'glassBlur',
      type: 'slider',
      title: 'Размытие стекла',
      min: 0,
      max: 16,
      step: 1,
      defaultValue: GLASS_BLUR_DEFAULT,
      unit: 'px',
    },
    { key: 'accentSwitches', type: 'switch', title: 'Переключатели цвета акцента' },
    {
      key: 'customCss', type: 'text', title: 'Свой CSS', placeholder: '.Message { opacity: 0.9 }',
    },
  ],
}, {
  page: 'look',
  title: 'Погода',
  features: [
    {
      key: 'weather',
      type: 'select',
      title: 'Осадки',
      description: 'Не мешает нажимать',
      options: [['', 'Нет'], ['snow', 'Снег'], ['rain', 'Дождь'], ['storm', 'Дождь с грозой']],
    },
    {
      key: 'rainPower',
      type: 'select',
      title: 'Сила дождя',
      options: [['', 'Обычный'], ['light', 'Моросит'], ['heavy', 'Ливень']],
    },
    {
      key: 'rainSlant', type: 'slider', title: 'Наклон дождя',
      min: -35, max: 35, step: 1, defaultValue: RAIN_SLANT_DEFAULT, unit: '°',
    },
    {
      key: 'rainSplashes',
      type: 'switch',
      title: 'Брызги',
      description: 'Капли разбиваются о сообщения, кнопки и низ экрана',
    },
    {
      key: 'rainAlways',
      type: 'switch',
      title: 'Не прятать дождь при прокрутке',
      description: 'На телефоне он на это время пропадает, чтобы чат листался плавно',
    },
    {
      key: 'weatherRest',
      type: 'switch',
      title: 'Прятать без касаний',
      description: 'Через полминуты погода тает и не тратит батарею, а от касания возвращается',
    },
    {
      key: 'stormPace',
      type: 'select',
      title: 'Вспышки молнии',
      options: [['', 'Обычно'], ['rare', 'Редко'], ['often', 'Часто']],
    },
  ],
}, {
  page: 'profile',
  tab: 'back',
  title: 'Баннер сверху',
  features: [
    {
      key: 'profileBanner',
      type: 'select',
      title: 'Баннер',
      options: [...GRADIENT_OPTIONS, ['picture', 'Свой']],
      colors: 'several',
    },
    {
      key: 'profileBannerDim', type: 'slider', title: 'Затемнение',
      min: 0, max: 80, step: 5, defaultValue: 15, unit: '%',
    },
    {
      key: 'bannerY', type: 'slider', title: 'Выше или ниже',
      min: 0, max: 100, step: 2, defaultValue: 50, unit: '%',
    },
    {
      key: 'bannerZoom', type: 'slider', title: 'Приближение',
      min: 100, max: 250, step: 5, defaultValue: 100, unit: '%',
    },
    {
      key: 'bannerBlur', type: 'slider', title: 'Размытие',
      min: 0, max: 40, step: 1, defaultValue: 0, unit: '',
    },
    {
      key: 'bannerSound',
      type: 'switch',
      title: 'Звук баннера',
      description: 'Если баннер — видео. У тебя включается сам, у других по кнопке',
    },
  ],
}, {
  page: 'profile',
  tab: 'back',
  title: 'Фон в списке чатов',
  features: [
    {
      key: 'bannerInList',
      type: 'switch',
      title: 'Показывать фон',
      description: 'За твоим именем в списке. Его увидят те, у кого есть чат с тобой',
    },
    {
      key: 'rowBanner',
      type: 'select',
      title: 'Фон',
      options: [['', 'Баннер профиля'], ...GRADIENT_OPTIONS.slice(1), ['picture', 'Свой']],
      colors: 'several',
    },
    {
      key: 'rowDim', type: 'slider', title: 'Затемнение',
      min: 0, max: 80, step: 5, defaultValue: 15, unit: '%',
    },
    {
      key: 'rowY', type: 'slider', title: 'Выше или ниже',
      min: 0, max: 100, step: 2, defaultValue: 50, unit: '%',
    },
  ],
}, {
  page: 'profile',
  tab: 'back',
  title: 'Фон всей страницы',
  features: [
    {
      key: 'pageBack',
      type: 'select',
      title: 'Фон',
      options: [...GRADIENT_OPTIONS, ['picture', 'Свой']],
      colors: 'several',
    },
    {
      key: 'pageDim', type: 'slider', title: 'Затемнение',
      min: 0, max: 80, step: 5, defaultValue: 20, unit: '%',
    },
    {
      key: 'pageBlur', type: 'slider', title: 'Размытие',
      min: 0, max: 40, step: 1, defaultValue: 0, unit: '',
    },
    {
      key: 'pageX', type: 'slider', title: 'Левее или правее',
      min: 0, max: 100, step: 1, defaultValue: 50, unit: '%',
    },
    {
      key: 'pageZoom', type: 'slider', title: 'Приближение',
      min: 100, max: 250, step: 5, defaultValue: 100, unit: '%',
    },
    {
      key: 'pageScroll',
      type: 'switch',
      title: 'Листается вместе с профилем',
      description: 'Свой фон уезжает вверх, а под ним идёт его отражение',
    },
    {
      key: 'pageEffect',
      type: 'select',
      title: 'Поверх фона падают',
      options: [
        ['', 'Ничего'], ['snow', 'Снег'], ['hearts', 'Сердечки'], ['sakura', 'Лепестки'], ['stars', 'Звёзды'],
        ['bubbles', 'Пузыри'], ['sparks', 'Искры'],
      ],
    },
    { key: 'profileStill', type: 'switch', title: 'Без движения', description: 'Меньше тратит батарею' },
  ],
}, {
  page: 'profile',
  tab: 'avatar',
  title: 'Форма и рамка',
  features: [
    { key: 'avatarShape', type: 'select', title: 'Форма аватарки', options: AVATAR_SHAPE_OPTIONS },
    {
      key: 'avatarRing',
      type: 'select',
      title: 'Рамка аватарки',
      options: [...GRADIENT_OPTIONS, ['picture', 'Своя']],
      colors: 'several',
    },
    { key: 'ringStyle', type: 'select', title: 'Вид рамки', options: RING_STYLE_OPTIONS },
    {
      key: 'ringWidth', type: 'slider', title: 'Толщина рамки',
      min: 1, max: 12, step: 1, defaultValue: 4, unit: '%',
    },
  ],
}, {
  page: 'profile',
  tab: 'avatar',
  title: 'Подарки',
  features: [
    {
      key: 'giftBubbles',
      type: 'switch',
      title: 'Подарки в пузырях',
      description: 'Закреплённые подарки летают вокруг аватарки',
    },
  ],
}, {
  page: 'profile',
  tab: 'name',
  title: 'Имя',
  features: [
    { key: 'nameFont', type: 'select', title: 'Шрифт имени', options: NAME_FONT_OPTIONS },
    {
      key: 'nameStyle', type: 'select', title: 'Цвет имени', options: GRADIENT_OPTIONS, colors: 'several',
    },
    {
      key: 'nameGlow', type: 'select', title: 'Свечение имени', options: GLOW_OPTIONS, colors: 'one',
    },
  ],
}, {
  page: 'profile',
  tab: 'blocks',
  title: 'Вид блоков',
  features: [
    {
      key: 'blockFill', type: 'slider', title: 'Плотность',
      min: 0, max: 100, step: 5, defaultValue: 100, unit: '%',
    },
    {
      key: 'blockBlur', type: 'slider', title: 'Размытие под блоком',
      min: 0, max: 40, step: 1, defaultValue: 12, unit: '',
    },
    {
      key: 'blockRadius', type: 'slider', title: 'Скругление',
      min: 0, max: 40, step: 1, defaultValue: 24, unit: '',
    },
    {
      key: 'blockColor', type: 'select', title: 'Цвет блоков', options: COLOR_OPTIONS, colors: 'one',
    },
    { key: 'blockBorder', type: 'switch', title: 'Тонкая обводка' },
    {
      key: 'pageText',
      type: 'select',
      title: 'Цвет текста',
      options: [['', 'Как в теме'], ['light', 'Белый'], ['dark', 'Чёрный']],
    },
    { key: 'pageFont', type: 'select', title: 'Шрифт в профиле', options: NAME_FONT_OPTIONS },
  ],
}, {
  page: 'profile',
  tab: 'share',
  title: 'Где показывать',
  features: [
    {
      key: 'profileLook',
      type: 'switch',
      title: 'Своё оформление профиля',
      description: 'Другие увидят его, когда ты нажмёшь «Показать всем»',
    },
    { key: 'profileLookInChats', type: 'switch', title: 'Рамка и имя не только в профиле' },
  ],
}, {
  page: 'profile',
  tab: 'share',
  title: 'Другие в Mirokogram',
  features: [
    { key: 'othersLooks', type: 'switch', title: 'Показывать их оформление' },
    {
      key: 'othersMedia',
      type: 'switch',
      title: 'Загружать их баннеры и рамки',
      description: 'Без этого останутся только готовые цвета, шрифты и украшения',
    },
    { key: 'mgBadges', type: 'switch', title: 'Галочки Mirokogram', description: 'Рядом с именами тех, кто с нами' },
  ],
}, {
  page: 'profile',
  tab: 'name',
  title: 'Свои сообщения',
  features: [
    { key: 'ownBubbles', type: 'switch', title: 'Свой цвет пузырьков' },
    {
      key: 'bubbleStyle', type: 'select', title: 'Цвет пузырьков', options: GRADIENT_OPTIONS, colors: 'several',
    },
  ],
}, {
  page: 'fonts',
  title: 'Шрифт приложения',
  features: [
    {
      key: 'font',
      type: 'select',
      title: 'Шрифт',
      options: [
        ['', 'Обычный'], ['ui-rounded, "Nunito"', 'Круглый'], ['ui-serif, Georgia', 'С засечками'],
        ['ui-monospace, Menlo', 'Моноширинный'], ['"Avenir Next", "Segoe UI"', 'Avenir'],
        ['"Comic Sans MS", "Chalkboard SE"', 'Рукописный'],
      ],
    },
  ],
}, {
  page: 'list',
  title: 'Список чатов',
  features: [
    {
      key: 'chatLines',
      type: 'select',
      title: 'Строк в чате',
      options: [['', 'Имя и две строки'], ['one', 'Имя и одна строка']],
    },
    { key: 'squarePins', type: 'switch', title: 'Без фона у закреплённых' },
    { key: 'hideStories', type: 'switch', title: 'Скрыть истории' },
    { key: 'hideArchive', type: 'switch', title: 'Скрыть архив', description: 'Он останется в «Меню»' },
    { key: 'hideDividers', type: 'switch', title: 'Без линий между чатами' },
    { key: 'hideTicks', type: 'switch', title: 'Скрыть галочки' },
    { key: 'hideChatTime', type: 'switch', title: 'Скрыть время' },
    { key: 'hideOnlineDots', type: 'switch', title: 'Скрыть точку «в сети»' },
    { key: 'hideVerified', type: 'switch', title: 'Скрыть галочки официальных' },
    { key: 'hideFab', type: 'switch', title: 'Скрыть кнопку нового сообщения' },
    { key: 'hidePreview', type: 'switch', title: 'Скрыть текст последнего сообщения' },
    { key: 'hideMutedBadges', type: 'switch', title: 'Скрыть счётчики чатов без звука' },
    { key: 'hideEmojiStatus', type: 'switch', title: 'Скрыть эмодзи-статусы и звёзды Premium' },
  ],
}, {
  page: 'list',
  title: 'Нижняя панель',
  features: [
    {
      key: 'tabStyle', type: 'select', title: 'Вид панели', options: [['', 'Капсула'], ['glass', 'Капля с подписями']],
    },
  ],
}, {
  page: 'list',
  title: 'Панель «Капсула»',
  features: [
    { key: 'pillOrder', type: 'order', title: 'Порядок вкладок' },
    {
      key: 'pillButton',
      type: 'select',
      title: 'Кнопка справа',
      options: [['', 'Музыка'], ['compose', 'Написать'], ['none', 'Нет']],
    },
    {
      key: 'pillFill', type: 'slider', title: 'Плотность',
      min: 0, max: 100, step: 5, defaultValue: PILL_FILL_DEFAULT, unit: '%',
    },
    { key: 'pillCalls', type: 'switch', title: 'Вкладка «Звонки»' },
    { key: 'pillNews', type: 'switch', title: 'Вкладка «Новости»' },
    { key: 'pillMusic', type: 'switch', title: 'Вкладка «Музыка»' },
    { key: 'pillNoContacts', type: 'switch', title: 'Скрыть «Контакты»' },
    { key: 'pillNoProfile', type: 'switch', title: 'Скрыть «Профиль»' },
  ],
}, {
  page: 'list',
  title: 'Панель «Капля с подписями»',
  features: [
    { key: 'tabOrder', type: 'order', title: 'Порядок вкладок' },
    { key: 'hideTabLabels', type: 'switch', title: 'Без подписей' },
    { key: 'hideCallsTab', type: 'switch', title: 'Скрыть «Звонки»' },
    { key: 'hideNewsTab', type: 'switch', title: 'Скрыть «Новости»' },
    { key: 'hideMusicTab', type: 'switch', title: 'Скрыть «Музыку»' },
  ],
}, {
  page: 'folders',
  title: 'Вкладки папок',
  features: [
    {
      key: 'folderTitle',
      type: 'select',
      title: 'Что на вкладке',
      options: [['', 'Название'], ['both', 'Эмодзи и название'], ['icon', 'Только эмодзи']],
    },
    {
      key: 'folderStyle',
      type: 'select',
      title: 'Вид вкладок',
      options: [['', 'Общая капсула'], ['separate', 'Отдельные кнопки'], ['line', 'Подчёркивание']],
    },
    {
      key: 'folderSize',
      type: 'select',
      title: 'Размер',
      options: [['', 'Обычный'], ['small', 'Мелкий'], ['large', 'Крупный']],
    },
    { key: 'hideFolderCounters', type: 'switch', title: 'Скрыть счётчики' },
    { key: 'noFolderSwipe', type: 'switch', title: 'Не листать папки свайпом' },
    {
      key: 'hideFolders', type: 'switch', title: 'Скрыть вкладки папок', description: 'Сами папки никуда не денутся',
    },
  ],
}, {
  page: 'motion',
  title: 'Батарея',
  features: [
    {
      key: 'powerSaving',
      type: 'select',
      title: 'Лёгкий режим',
      description: 'Без стекла, погоды, автовоспроизведения и бесконечных стикеров',
      options: [['', 'Когда телефон экономит заряд'], ['always', 'Всегда'], ['never', 'Никогда']],
    },
  ],
}, {
  page: 'motion',
  title: 'Скорость',
  features: [
    {
      key: 'motion',
      type: 'switch',
      title: 'Анимации на каждое действие',
      description: 'Кнопки, меню, окна и переключатели пружинят',
    },
    {
      key: 'speed',
      type: 'slider',
      title: 'Скорость анимаций',
      min: 50,
      max: 200,
      step: 10,
      defaultValue: SPEED_DEFAULT,
      unit: '%',
    },
    {
      key: 'screenMotion',
      type: 'select',
      title: 'Переход между экранами',
      options: [['', 'Сдвиг, как в iOS'], ['fade', 'Растворение']],
    },
    { key: 'typingMotion', type: 'switch', title: 'Буквы выезжают при вводе' },
    {
      key: 'typingDust', type: 'switch', title: 'Стёртые буквы рассыпаются', description: 'Вместе с анимацией ввода',
    },
    { key: 'typingCursor', type: 'switch', title: 'Плавный курсор', description: 'Вместе с анимацией ввода' },
  ],
}, {
  page: 'chats',
  title: 'Кнопки в шапке чата',
  features: [
    { key: 'headerSearch', type: 'switch', title: 'Поиск', description: 'Кнопка рядом с меню чата' },
    { key: 'headerCall', type: 'switch', title: 'Звонок', description: 'В личных чатах' },
    { key: 'headerOrder', type: 'order', title: 'Порядок кнопок' },
  ],
}, {
  page: 'chats',
  title: 'Звук',
  features: [
    {
      key: 'voiceWithoutPlayer',
      type: 'switch',
      title: 'Голосовые и кружки без плеера в шторке',
      description: 'На айфоне они тогда молчат в беззвучном режиме. С выключенным экраном звук может прерваться',
    },
    {
      key: 'musicWithoutPlayer',
      type: 'switch',
      title: 'Музыка без плеера в шторке',
      description: 'То же самое, и переключать треки с экрана блокировки не получится',
    },
  ],
}, {
  page: 'chats',
  title: 'Видеоплеер',
  features: [
    {
      key: 'videoSkip',
      type: 'select',
      title: 'Перемотка двойным тапом',
      options: [['5', '5 секунд'], ['', '10 секунд'], ['15', '15 секунд'], ['30', '30 секунд']],
    },
    {
      key: 'videoHold',
      type: 'select',
      title: 'Ускорение удержанием',
      options: [['', 'В 2 раза'], ['1.5', 'В 1,5 раза'], ['3', 'В 3 раза'], ['none', 'Выключено']],
    },
    { key: 'videoNoLoop', type: 'switch', title: 'Не повторять короткие видео' },
  ],
}, {
  page: 'chats',
  title: 'Чаты',
  features: [
    {
      key: 'money',
      type: 'switch',
      title: 'Суммы в своей валюте',
      description: 'Нажми на сумму вроде $10 млн в сообщении — покажу, сколько это. Курсы: exchangerate-api.com',
    },
    {
      key: 'moneyTo',
      type: 'select',
      title: 'Своя валюта',
      options: [
        ['', 'Рубль'], ['EUR', 'Евро'], ['USD', 'Доллар'], ['UAH', 'Гривна'],
        ['KZT', 'Тенге'], ['BYN', 'Белорусский рубль'],
      ],
    },
    {
      key: 'doubleTap',
      type: 'select',
      title: 'Двойной тап по чужому',
      options: [
        ['', 'Реакция'], ['reply', 'Ответить'], ['copy', 'Скопировать текст'], ['forward', 'Переслать'],
        ['save', 'В Избранное'], ['repeat', 'Повторить'], ['none', 'Ничего'],
      ],
    },
    {
      key: 'doubleTapOwn',
      type: 'select',
      title: 'Двойной тап по своему',
      options: [
        ['', 'Как по чужому'], ['edit', 'Изменить'], ['delete', 'Удалить'], ['reaction', 'Реакция'],
        ['reply', 'Ответить'], ['copy', 'Скопировать текст'], ['forward', 'Переслать'], ['save', 'В Избранное'],
        ['repeat', 'Повторить'], ['none', 'Ничего'],
      ],
    },
    { key: 'seconds', type: 'switch', title: 'Время с секундами' },
    { key: 'showMessageId', type: 'switch', title: 'ID рядом со временем' },
    {
      key: 'exactNumbers', type: 'switch', title: 'Точные числа', description: '12 345 вместо 12.3K',
    },
    { key: 'noSwipeReply', type: 'switch', title: 'Отключить свайп для ответа' },
    { key: 'hideGroupAvatars', type: 'switch', title: 'Скрыть аватарки в группах' },
    { key: 'hideViews', type: 'switch', title: 'Скрыть счётчик просмотров' },
    { key: 'hideMessageTime', type: 'switch', title: 'Скрыть время сообщений' },
    { key: 'hideDates', type: 'switch', title: 'Скрыть даты между сообщениями' },
    { key: 'hideRanks', type: 'switch', title: 'Скрыть звания в группах' },
    {
      key: 'reactionsMotion',
      type: 'select',
      title: 'Реакции под сообщениями',
      options: [['', 'Играют при появлении'], ['always', 'Играют постоянно'], ['off', 'Стоят на месте']],
    },
    { key: 'hideReactions', type: 'switch', title: 'Скрыть реакции' },
    { key: 'hideShareButton', type: 'switch', title: 'Скрыть кнопку пересылки у постов' },
    { key: 'hideComments', type: 'switch', title: 'Скрыть кнопку комментариев' },
    { key: 'hideBotButton', type: 'switch', title: 'Скрыть кнопку меню ботов' },
    {
      key: 'noZalgo', type: 'switch', title: 'Убирать «залипший» текст', description: 'Z̷̢a̵l̴g̶o и подобное',
    },
  ],
}, {
  page: 'messages',
  title: 'Удалённые',
  features: [
    {
      key: 'keepDeleted',
      type: 'switch',
      title: 'Сохранять удалённые сообщения',
      description: 'Останутся в чате с пометкой, если успели прийти на этот телефон. Кроме исчезающих',
    },
    {
      key: 'keepChats',
      type: 'switch',
      title: 'Оставлять удалённые чаты',
      description: 'Человек удалил чат у вас обоих, а у тебя переписка останется: всё, что успело загрузиться',
    },
    {
      key: 'keepOwnDeleted',
      type: 'switch',
      title: 'Оставлять и то, что удалил сам',
      description: 'Вместе с сохранением удалённых. Удалишь второй раз, и пропадёт совсем',
    },
    { key: 'deletedMark', type: 'text', title: 'Текст метки', placeholder: 'удалено', isLine: true },
    { key: 'deletedMarkRed', type: 'switch', title: 'Красная метка' },
    { key: 'deletedOpaque', type: 'switch', title: 'Не делать удалённые бледными' },
    {
      key: 'quoteDeleted',
      type: 'switch',
      title: 'Цитата в ответах на удалённые',
      description: 'Текст удалённого встанет над ответом свёрнутой цитатой',
    },
  ],
}, {
  page: 'messages',
  title: 'Режим призрака',
  features: [
    {
      key: 'ghost',
      type: 'switch',
      title: 'Режим призрака',
      description: 'Включается и в меню над чатами. Правила Telegram такое запрещают, так что на свой риск',
    },
    {
      key: 'ghostOffline',
      type: 'switch',
      title: 'Не показывать «в сети»',
      description: 'После отправки «в сети» мелькнёт примерно на секунду',
    },
    {
      key: 'ghostRead',
      type: 'switch',
      title: 'Не отмечать прочитанным',
      description: 'Собеседник не увидит, что ты прочитал',
    },
    {
      key: 'ghostReadLocal',
      type: 'switch',
      title: 'Убирать метку непрочитанного у себя',
      description: 'Посмотрел чат, и счётчик пропал, но только на этом устройстве',
    },
    {
      key: 'ghostReadOnAction',
      type: 'switch',
      title: 'Читать, когда отвечаешь',
      description: 'Ответил, поставил реакцию или проголосовал, и чат отметится прочитанным',
    },
    {
      key: 'ghostDelay',
      type: 'switch',
      title: 'Отправлять через отложку',
      description: 'Сообщение уйдёт через 12 секунд, зато «в сети» не мелькнёт. Файлы и фото уходят сразу',
    },
    { key: 'ghostTyping', type: 'switch', title: 'Не показывать «печатает»' },
    { key: 'ghostStories', type: 'switch', title: 'Смотреть истории незаметно' },
  ],
}, {
  page: 'messages',
  title: 'Правки и скрытие',
  features: [
    {
      key: 'showSpoilers',
      type: 'switch',
      title: 'Показывать спойлеры сразу',
      description: 'Скрытый текст, фото и видео откроются без нажатия. Одноразовых и 18+ это не касается',
    },
    {
      key: 'saveEdits',
      type: 'switch',
      title: 'Сохранять историю правок',
      description: 'Зажми изменённое сообщение → «История правок»',
    },
    { key: 'messageFilters', type: 'switch', title: 'Скрывать сообщения по фильтрам' },
    {
      key: 'hiddenWords',
      type: 'text',
      title: 'Размывать сообщения со словами',
      placeholder: 'ставки, казино, розыгрыш',
    },
  ],
}, {
  page: 'menu',
  title: 'Вид меню',
  features: [
    {
      key: 'menuGroup',
      type: 'switch',
      title: 'Главное снизу значками',
      description: 'Ответить, скопировать, переслать и удалить встают в ряд под остальными пунктами',
    },
    {
      key: 'menuDim',
      type: 'switch',
      title: 'Поднимать сообщение',
      description: 'Сообщение встаёт по центру. Иначе остаётся на своём месте',
    },
    {
      key: 'menuBlur',
      type: 'switch',
      title: 'Размывать фон',
      description: 'Фон и другие сообщения размываются, пока открыто меню',
    },
    { key: 'menuSolid', type: 'switch', title: 'Меню без стекла' },
    { key: 'bigMenu', type: 'switch', title: 'Крупные пункты' },
    { key: 'hideMenuReactions', type: 'switch', title: 'Без панели реакций' },
  ],
}, {
  page: 'menu',
  title: 'Порядок пунктов',
  features: [{ key: 'menuOrder', type: 'order', title: 'Порядок пунктов' }],
}, {
  page: 'menu',
  title: 'Свои пункты',
  features: [
    { key: 'menuSave', type: 'switch', title: 'В Избранное' },
    { key: 'menuRepeat', type: 'switch', title: 'Повторить', description: 'Отправляет тот же текст ещё раз' },
    { key: 'menuCopyId', type: 'switch', title: 'Скопировать ID сообщения' },
    { key: 'menuCopySender', type: 'switch', title: 'Скопировать ID отправителя' },
    { key: 'menuSpeak', type: 'switch', title: 'Прочитать вслух' },
    { key: 'menuStats', type: 'switch', title: 'Посчитать слова и символы' },
    { key: 'menuHideSender', type: 'switch', title: 'Теневой бан', description: 'Скрыть человека только у себя' },
    { key: 'menuDetails', type: 'switch', title: 'Подробности', description: 'Даты, просмотры, данные вложения' },
    {
      key: 'menuTranslate',
      type: 'switch',
      title: 'Перевести',
      description: 'Текст уходит в Google Переводчик или в твой ИИ',
    },
    { key: 'menuPicture', type: 'switch', title: 'Сообщение картинкой' },
    { key: 'menuAi', type: 'switch', title: 'Спросить ИИ о сообщении', description: 'Нужен ключ из раздела «ИИ»' },
    {
      key: 'menuTranscribe',
      type: 'switch',
      title: 'Расшифровать голосовое',
      description: 'Без Premium, через Gemini с твоим ключом',
    },
  ],
}, {
  page: 'menu',
  title: 'Убрать лишнее',
  features: [
    { key: 'hideMenuPin', type: 'switch', title: 'Без «Закрепить»' },
    { key: 'hideMenuLink', type: 'switch', title: 'Без «Копировать ссылку»' },
    { key: 'hideMenuSelect', type: 'switch', title: 'Без «Выбрать»' },
    { key: 'hideMenuReport', type: 'switch', title: 'Без «Пожаловаться»' },
    { key: 'hideMenuSeen', type: 'switch', title: 'Без списка просмотревших' },
  ],
}, {
  page: 'ai',
  title: 'Перевод',
  features: [
    {
      key: 'translator', type: 'select', title: 'Переводчик', options: [['', 'Google'], ['ai', 'Мой ИИ']],
    },
    {
      key: 'translateTo',
      type: 'select',
      title: 'Язык перевода',
      options: [
        ['', 'Русский'], ['en', 'Английский'], ['uk', 'Украинский'], ['de', 'Немецкий'], ['es', 'Испанский'],
        ['fr', 'Французский'], ['tr', 'Турецкий'], ['zh-CN', 'Китайский'], ['ja', 'Японский'],
      ],
    },
  ],
}, {
  page: 'ai',
  title: 'ИИ',
  features: [
    {
      key: 'aiProvider',
      type: 'select',
      title: 'Сервис',
      options: [['', 'Gemini'], ['openai', 'ChatGPT и совместимые']],
    },
    {
      key: 'aiKey',
      type: 'text',
      title: 'API-ключ',
      description: 'Хранится только на этом устройстве. Запросы и тексты уходят прямо в выбранный сервис',
      placeholder: 'Вставь свой ключ',
      isLine: true,
      isSecret: true,
    },
    {
      key: 'aiModel',
      type: 'text',
      title: 'Модель',
      description: 'Для Gemini можно не указывать',
      placeholder: 'gemini-flash-latest',
      isLine: true,
    },
    {
      key: 'aiUrl',
      type: 'text',
      title: 'Адрес сервиса',
      description: 'Только для совместимых с ChatGPT',
      placeholder: 'https://api.openai.com/v1',
      isLine: true,
    },
  ],
}, {
  page: 'send',
  title: 'Кнопки у поля ввода',
  features: [
    {
      key: 'composerLayout',
      type: 'select',
      title: 'Скрепка и микрофон',
      options: [
        ['', 'Как обычно'], ['mirror', 'Наоборот'], ['right', 'Справа'], ['left', 'Слева'],
      ],
    },
    { key: 'emojiLeft', type: 'switch', title: 'Смайлы перед текстом' },
  ],
}, {
  page: 'send',
  title: 'Отправка',
  features: [
    {
      key: 'smartInput',
      type: 'switch',
      title: 'Умная строка ввода',
      description: 'Напиши 2+2=, 10 км=, 100 usd в eur= или 15:00 мск в токио= — и появится ответ',
    },
    {
      key: 'textStyle',
      type: 'select',
      title: 'Стиль текста по умолчанию',
      options: [
        ['', 'Обычный'], ['MessageEntityBold', 'Жирный'], ['MessageEntityItalic', 'Курсив'],
        ['MessageEntityCode', 'Моноширинный'], ['MessageEntityStrike', 'Зачёркнутый'],
        ['MessageEntityUnderline', 'Подчёркнутый'], ['MessageEntitySpoiler', 'Спойлер'],
        ['MessageEntityBlockquote', 'Цитата'],
      ],
    },
    {
      key: 'alwaysSilent', type: 'switch', title: 'Всегда без звука', description: 'Уведомление придёт тихо',
    },
    { key: 'capitalize', type: 'switch', title: 'Начинать с большой буквы' },
    { key: 'noFinalDot', type: 'switch', title: 'Убирать точку в конце' },
    {
      key: 'replacements',
      type: 'text',
      title: 'Автозамены',
      description: 'По одной в строке',
      placeholder: 'спс = спасибо\nкст = кстати',
    },
    { key: 'signature', type: 'text', title: 'Подпись к сообщениям', placeholder: 'Добавляется в конец' },
    { key: 'hideEmojiButton', type: 'switch', title: 'Скрыть кнопку эмодзи' },
    { key: 'hideSendAs', type: 'switch', title: 'Скрыть выбор «от чьего имени»' },
    { key: 'noLinkPreview', type: 'switch', title: 'Без предпросмотра ссылок' },
    { key: 'confirmVoice', type: 'switch', title: 'Спрашивать перед записью голосового' },
    { key: 'confirmStickers', type: 'switch', title: 'Спрашивать перед отправкой стикера и GIF' },
  ],
}, {
  page: 'privacy',
  title: 'Экран и приватность',
  features: [
    {
      key: 'streamer',
      type: 'switch',
      title: 'Режим стримера',
      description: 'Размывает имена, аватарки и сообщения, пока не нажмёшь',
    },
    {
      key: 'blurInactive',
      type: 'switch',
      title: 'Размывать при сворачивании',
      description: 'Чаты не видно в списке открытых приложений',
    },
    { key: 'hideOthersStatus', type: 'switch', title: 'Скрыть «в сети» под именем' },
    { key: 'hidePhone', type: 'switch', title: 'Скрыть номера телефонов' },
    { key: 'showIds', type: 'switch', title: 'ID в профиле', description: 'Нажми на него, чтобы скопировать' },
    {
      key: 'directLinks',
      type: 'switch',
      title: 'Открывать ссылки без вопроса',
      description: 'Пропадёт окно, где виден настоящий адрес ссылки',
    },
    { key: 'keepAwake', type: 'switch', title: 'Не гасить экран' },
  ],
}];

const STORAGE_KEY = 'tt-features';
const BODY_CLASS_PREFIX = 'mg-';
// Texts that have editors of their own
export const EDITOR_KEYS = ['decorList', 'listAvatar', 'chatAvatar', 'profileBlocks'];
const DEFAULT_VALUES: Record<string, FeatureValue> = {
  rainSplashes: true, weatherRest: true, giftBubbles: true,
  iosUi: IS_MOBILE, motion: IS_MOBILE, typingMotion: IS_MOBILE, menuBlur: IS_MOBILE, chatShade: IS_MOBILE,
  inAppBanners: IS_MOBILE, bannersUnmuted: true, bannersMentions: true, bannersAllPrivate: true, bannersTopic: true,
  bannersUsers: true, bannersGroups: true, bannersChannels: true, bannersBots: true, bannersBlur: true,
  bannersVibration: true, silentWhileOpen: true, liveWallpaper: true,
  bannerInList: true, othersLooks: true, othersMedia: true, looksGuard: true, mgBadges: true,
  ghostOffline: true, ghostRead: true, ghostReadLocal: true, ghostTyping: true, ghostStories: true,
  keepChats: true, saveEdits: true, quoteDeleted: true, messageFilters: true, menuHideSender: true,
};

let values: Record<string, FeatureValue> = readValues();
const listeners = new Set<NoneToVoidFunction>();
let hiddenWords: string[] = [];
let styleElement: HTMLStyleElement | undefined;
let wakeLock: { release: () => Promise<void> } | undefined;

function readValues(): Record<string, FeatureValue> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? moveOldValues(parsed as Record<string, FeatureValue>) : {};
  } catch {
    return {};
  }
}

// Snow was a switch of its own
function moveOldValues({ snow, ...rest }: Record<string, FeatureValue>) {
  return snow === true && rest.weather === undefined ? { ...rest, weather: 'snow' } : rest;
}

export function getIsFeatureOn(key: string) {
  return (values[key] ?? DEFAULT_VALUES[key]) === true;
}

export function getFeatureText(key: string) {
  const value = values[key];
  return typeof value === 'string' ? value : '';
}

export function getFeatureNumber(key: string, defaultValue: number) {
  const value = values[key];
  return typeof value === 'number' ? value : defaultValue;
}

export function getIsPillTabBar() {
  return getFeatureText('tabStyle') !== 'glass';
}

export function getHasPillTab(tabId: string) {
  return getIsPillTabBar() && getShownLayout('pillOrder').some(({ id }) => id === tabId);
}

/** The button beside the capsule */
export function getPillButton(): 'music' | 'compose' | undefined {
  const button = getFeatureText('pillButton');
  if (!getIsPillTabBar() || button === 'none' || getIsFeatureOn('hideFab')) return undefined;
  return button === 'compose' || getHasPillTab('music') ? 'compose' : 'music';
}

export function getShownLayout(key: LayoutKey) {
  return readLayout(key, getFeatureText(key)).filter(({ hiddenBy, shownBy }) => (
    !(hiddenBy && getIsFeatureOn(hiddenBy)) && (!shownBy || getIsFeatureOn(shownBy))
  ));
}

export function setShownLayout(key: LayoutKey, shownIds: string[]) {
  setFeature(key, writeLayout(readLayout(key, getFeatureText(key)), shownIds));
}

export function getIsLayoutChanged(key: LayoutKey) {
  return readLayout(key, getFeatureText(key)).some(({ id }, index) => id !== LAYOUT_ITEMS[key][index].id);
}

export function getAllFeatures() {
  return FEATURE_SECTIONS.flatMap(({ features }) => features);
}

export function setFeature(key: string, value: FeatureValue) {
  applyValues({ ...values, [key]: value });
}

/** What has been set, without the default value */
export function getFeatureValue(key: string): FeatureValue | undefined {
  return values[key];
}

/** Nothing instead of a value brings back the default one */
export function changeFeatures(changes: Record<string, FeatureValue | undefined>) {
  applyValues(omitUndefined({ ...values, ...changes }) as Record<string, FeatureValue>);
}

export function resetFeatures() {
  applyValues({});
}

export function exportFeatures() {
  // The result is meant for sharing, the key is not
  return JSON.stringify({ ...values, aiKey: undefined });
}

export function importFeatures(json: string) {
  const parsed = JSON.parse(json) as Record<string, unknown>;
  const imported: Record<string, FeatureValue> = { aiKey: getFeatureText('aiKey') };
  getAllFeatures().forEach(({ key, type }) => {
    const value = parsed[key];
    const expected = type === 'switch' ? 'boolean' : type === 'slider' ? 'number' : 'string';
    if (key !== 'aiKey' && typeof value === expected) imported[key] = value as FeatureValue;
  });
  EDITOR_KEYS.forEach((key) => {
    const value = parsed[key];
    if (typeof value === 'string') imported[key] = value;
  });
  if (parsed.snow === true) imported.snow = true;
  applyValues(moveOldValues(imported));
}

export function subscribeToFeatures(listener: NoneToVoidFunction) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function applyValues(newValues: Record<string, FeatureValue>) {
  values = newValues;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(values));
  } catch {
    // Storage is unavailable: settings stay until reload
  }
  applyFeatures();
  listeners.forEach((listener) => listener());
}

export function initFeatures() {
  initIosViewport();
  initCalmScroll();
  initSpeedReport();
  initPowerSaving();
  initShakeUndo();
  subscribeToPowerSaving(applyFeatures);
  void loadOwnFont();
  applyFeatures();
  document.addEventListener('visibilitychange', updateWakeLock);
  new MutationObserver(() => updateBarColor()).observe(document.documentElement, { attributeFilter: ['class'] });
}

function applyFeatures() {
  hiddenWords = getFeatureText('hiddenWords').toLowerCase().split(/[,\n]/).map((word) => word.trim()).filter(Boolean);

  getAllFeatures().forEach(({ key, type }) => {
    if (type !== 'switch') return;
    document.body.classList.toggle(`${BODY_CLASS_PREFIX}${key}`, getIsFeatureOn(key));
  });

  const isFade = getFeatureText('screenMotion') === 'fade';
  document.body.classList.toggle('mg-screenFade', isFade);
  document.body.classList.toggle('mg-screenSlide', !isFade && getIsFeatureOn('iosUi'));
  document.body.classList.toggle('mg-oneLineChats', getFeatureText('chatLines') === 'one');
  ['separate', 'line'].forEach((style) => {
    document.body.classList.toggle(`mg-folderStyle-${style}`, getFeatureText('folderStyle') === style);
  });
  ['mirror', 'right', 'left'].forEach((place) => {
    document.body.classList.toggle(`mg-composer-${place}`, getFeatureText('composerLayout') === place);
  });
  ['small', 'large'].forEach((size) => {
    document.body.classList.toggle(`mg-folderSize-${size}`, getFeatureText('folderSize') === size);
  });

  setPowerSavingMode(getFeatureText('powerSaving') as PowerSavingMode);
  const isSaving = getIsPowerSaving();
  document.body.classList.toggle('mg-saving', isSaving);

  const weather = isSaving ? '' : getFeatureText('weather') as Weather;
  document.body.classList.toggle('mg-snow', weather === 'snow');
  applyWeather({
    weather,
    power: (getFeatureText('rainPower') || 'normal') as RainPower,
    slant: getFeatureNumber('rainSlant', RAIN_SLANT_DEFAULT),
    withSplashes: getIsFeatureOn('rainSplashes'),
    stormPace: (getFeatureText('stormPace') || 'normal') as StormPace,
    isResting: getIsFeatureOn('weatherRest'),
  });

  if (!styleElement) {
    styleElement = document.createElement('style');
    document.head.appendChild(styleElement);
  }
  styleElement.textContent = buildStyles();
  applyIconSet(getFeatureText('iconSet'));
  updateBarColor();
  updateWakeLock();
}

// An old home screen icon paints the strip under the clock with this color
export function updateBarColor(onUpdate?: (color: string) => void) {
  requestMeasure(() => {
    const color = getComputedStyle(document.body).getPropertyValue('--color-background').trim();
    requestMutation(() => {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
      onUpdate?.(color);
    });
  });
}

function buildStyles() {
  const rules: string[] = [];
  const accent = getFeatureText('accent');
  const font = getFeatureText('font');
  const avatarRadius = getFeatureNumber('avatarRadius', 50);
  const bubbleRadius = getFeatureNumber('bubbleRadius', -1);
  const glassFill = getFeatureNumber('glassFill', GLASS_FILL_DEFAULT);
  const glassBlur = getFeatureNumber('glassBlur', GLASS_BLUR_DEFAULT);
  const speed = getFeatureNumber('speed', SPEED_DEFAULT);

  // Imported settings are text from outside, so only known values reach the page styles
  if (getIsKnownOption('accent', accent)) {
    rules.push(buildAccentRule(accent === 'system' ? SYSTEM_ACCENT! : accent));
  }
  if (getIsKnownOption('font', font) || OWN_FONTS.includes(font)) {
    // Has to win over the `body.is-ios` rule
    rules.push(`html[lang] body { --font-family: ${font}, system-ui, sans-serif !important;
      --font-family-rounded: var(--font-family) !important; }`);
  }
  if (avatarRadius !== 50) rules.push(`.Avatar { --radius: ${avatarRadius}% !important; }`);
  if (glassBlur !== GLASS_BLUR_DEFAULT) {
    rules.push(`body.mg-iosUi:not(.no-glass-effect) {
      --ios-glass-filter: blur(${glassBlur}px) saturate(165%) !important; }`);
  }
  if (speed !== SPEED_DEFAULT) {
    const getDuration = (duration: number) => Math.round(duration * SPEED_DEFAULT / speed);
    rules.push(`html body.is-ios, html body:not(.is-ios) {
      --layer-transition: ${getDuration(330)}ms cubic-bezier(0.32, 0.72, 0, 1) !important;
      --layer-transition-behind: ${getDuration(330)}ms cubic-bezier(0.32, 0.72, 0, 1) !important;
      --slide-transition: ${getDuration(270)}ms cubic-bezier(0.32, 0.72, 0, 1) !important;
      --select-transition: ${getDuration(200)}ms ease-out !important;
    }`);
  }
  if (glassFill !== GLASS_FILL_DEFAULT) {
    rules.push(`html:not(.theme-dark) body.mg-iosUi { --ios-glass-fill: rgb(255 255 255 / ${glassFill}%); }
      html.theme-dark body.mg-iosUi { --ios-glass-fill: rgb(58 58 62 / ${glassFill}%); }`);
  }
  if (bubbleRadius >= 0) {
    rules.push(`.Message { --border-radius-messages: ${bubbleRadius}px;
      --border-radius-messages-small: ${Math.min(bubbleRadius, 6)}px; }`);
  }
  rules.push(buildLayoutStyles(getFeatureText));
  rules.push(getFeatureText('customCss'));
  return rules.join('\n');
}

function getIsKnownOption(key: string, value: string) {
  const feature = getAllFeatures().find((current) => current.key === key);
  return Boolean(value) && feature?.type === 'select' && feature.options.some(([option]) => option === value);
}

async function updateWakeLock() {
  const isNeeded = getIsFeatureOn('keepAwake') && !document.hidden;
  try {
    if (isNeeded && !wakeLock) {
      wakeLock = await navigator.wakeLock?.request('screen');
    } else if (!isNeeded && wakeLock) {
      const previous = wakeLock;
      wakeLock = undefined;
      await previous.release();
    }
  } catch {
    wakeLock = undefined;
  }
}

export function getIsHiddenByWords(text?: string) {
  if (!hiddenWords.length || !text) return false;
  const lowerText = text.toLowerCase();
  return hiddenWords.some((word) => lowerText.includes(word));
}

export function transformOutgoingText(text: string) {
  // Bot commands, plugin commands and code have to reach the chat unchanged
  if (/^[./]\S/.test(text) || text.includes('```')) return text;

  // Links are kept as they are: odd parts are the captured links
  let result = text.split(/(https?:\/\/\S+)/i)
    .map((part, index) => (index % 2 ? part : applyReplacements(part))).join('');
  if (getIsFeatureOn('capitalize') && !/^https?:/i.test(result)) {
    result = result.charAt(0).toUpperCase() + result.slice(1);
  }
  if (getIsFeatureOn('noFinalDot')) result = result.replace(/([^.])\.$/, '$1');

  const signature = getFeatureText('signature').trim();
  return signature && !result.endsWith(signature) ? `${result}\n${signature}` : result;
}

function applyReplacements(text: string) {
  return getFeatureText('replacements').split('\n').reduce((result, line) => {
    const [from, ...rest] = line.split('=');
    const to = rest.join('=').trim();
    const word = from.trim();
    if (!word || !to) return result;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return result.replace(
      new RegExp(`(^|[^\\p{L}\\d_])${escaped}(?![\\p{L}\\d_])`, 'giu'), (_, before: string) => `${before}${to}`,
    );
  }, text);
}
