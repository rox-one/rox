/**
 * Date fields read English. A date typed in Russian ("завтра в 15:00", "через
 * 3 дня", "15 января") is rewritten here into the English the parsers know, so
 * there stays one grammar. Input without Cyrillic comes back unchanged.
 */

const CYRILLIC = /[а-яё]/i;

type Words = Record<string, readonly string[]>;

const WEEKDAYS: Words = {
  monday: ['понедельник', 'понедельника', 'понедельникам', 'пн'],
  tuesday: ['вторник', 'вторника', 'вторникам', 'вт'],
  wednesday: ['среда', 'среду', 'среды', 'средам', 'ср'],
  thursday: ['четверг', 'четверга', 'четвергам', 'чт'],
  friday: ['пятница', 'пятницу', 'пятницы', 'пятницам', 'пт'],
  saturday: ['суббота', 'субботу', 'субботы', 'субботам', 'сб'],
  sunday: ['воскресенье', 'воскресенья', 'воскресеньям', 'вс'],
};

const MONTHS: Words = {
  january: ['январь', 'января', 'янв'],
  february: ['февраль', 'февраля', 'фев', 'февр'],
  march: ['март', 'марта', 'мар'],
  april: ['апрель', 'апреля', 'апр'],
  may: ['май', 'мая'],
  june: ['июнь', 'июня', 'июн'],
  july: ['июль', 'июля', 'июл'],
  august: ['август', 'августа', 'авг'],
  september: ['сентябрь', 'сентября', 'сен', 'сент'],
  october: ['октябрь', 'октября', 'окт'],
  november: ['ноябрь', 'ноября', 'ноя', 'нояб'],
  december: ['декабрь', 'декабря', 'дек'],
};

/** What people type for each English word; the first form also completes. */
const WORDS: Words = {
  today: ['сегодня'],
  tomorrow: ['завтра'],
  yesterday: ['вчера'],
  ...WEEKDAYS,
  ...MONTHS,
  minute: ['минута', 'минуту', 'минуты', 'минут', 'мин', 'м'],
  hour: ['час', 'часа', 'часов', 'ч'],
  day: ['день', 'дня', 'дней', 'дн'],
  week: ['неделя', 'неделю', 'недели', 'недель', 'нед'],
  month: ['месяц', 'месяца', 'месяцев', 'мес'],
  year: ['год', 'года', 'лет'],
  every: ['каждый', 'каждую', 'каждое'],
  daily: ['ежедневно'],
  hourly: ['ежечасно'],
  weekdays: ['будни', 'будням'],
  '2': ['два', 'две'],
  '3': ['три'],
  '4': ['четыре'],
  '5': ['пять'],
};

const WORD_LIST = Object.entries(WORDS);
const ENGLISH = new Map(
  WORD_LIST.flatMap(([english, forms]) =>
    forms.map((form) => [form, english] as const)
  )
);

const MIN_COMPLETED_LENGTH = 2;
/** Prepositions that also start понедельник, завтра and неделя. */
const NEVER_COMPLETED = new Set(['по', 'за', 'не']);

const HOURS_MINUTES = String.raw`(\d{1,2})\s*(?:часов|часа|час|ч\.?)\s*(\d{2})(?:\s*(?:минуты|минуту|минута|минут|мин\.?|м))?(?=\s|$)`;
const CLOCK = String.raw`(\d{1,2}(?::\d{2})?)(?:\s*(?:часов|часа|час|ч))?`;

/**
 * Phrases that do not translate word by word, in order: each reads what the
 * ones before it left. JavaScript's `\b` does not see Cyrillic letters.
 */
const PHRASES: readonly (readonly [RegExp, string])[] = [
  [/ё/g, 'е'],
  [/(\d{4})\s*(?:года|г\.?)(?=\s|$)/g, '$1'],
  [/(\d{1,2})-?(?:го|ого|е)(?=\s|$)/g, '$1'],
  [/кон(?:ец|це|цу|ца)\s+недели/g, 'end of week'],
  [/следующ(?:ая|ей|ую)\s+недел[яюе]/g, 'next week'],
  [/послезавтра/g, '2 days'],
  [/полчаса/g, '30 minutes'],
  [/каждый\s+будний\s+день/g, 'weekdays'],
  [/(\d{1,2})\.(\d{2})(?=\s*(?:утра|дня|вечера|ночи))/g, '$1:$2'],
  [/(^|\s)в\s+(\d{1,2})\.(\d{2})(?=\s|$)/g, '$1в $2:$3'],
  // After "в" hours and minutes are a time; elsewhere "1 ч 30 мин" is a length.
  [new RegExp(String.raw`(^|\s)в\s+${HOURS_MINUTES}`, 'g'), '$1в $2:$3'],
  [/полдень/g, '12:00'],
  [/полночь/g, '0:00'],
  [new RegExp(String.raw`${CLOCK}\s*(?:утра|ночи)(?=\s|$)`, 'g'), '$1am'],
  [new RegExp(String.raw`${CLOCK}\s*вечера(?=\s|$)`, 'g'), '$1pm'],
  [/(^|\s)с\s+(\d{1,2})\s+до\s+(\d{1,2})(?=\s|$)/g, '$1$2:00-$3:00'],
  [/(^|\s)с\s+(\d{1,2}:\d{2})\s+до\s+(\d{1,2}:\d{2})/g, '$1$2-$3'],
  // "3 дня" is three days; only "в 3 дня" is an hour of the day.
  [new RegExp(String.raw`(^|\s)в\s+${CLOCK}\s+дня(?=\s|$)`, 'g'), '$1$2pm'],
  [/(^|\s)в\s+(\d{1,2}:\d{2})(?=\s|$)/g, '$1$2'],
  [/(^|\s)в\s+(\d{1,2})(?:\s*(?:часов|часа|час|ч))?(?=\s|$)/g, '$1$2:00'],
  [/(^|\s)(?:в|во|на|по|к)\s+(?=\S)/g, '$1'],
  // "3дня" and "3дн." are written together as often as "3d".
  [/(\d)(?=[а-я])/g, '$1 '],
  [/([а-я])(?=\d)/g, '$1 '],
];

function englishWord(word: string, beingTyped: boolean): string {
  const bare = word.replace(/[.,]$/, '');
  const exact = ENGLISH.get(bare);
  if (exact) return exact;
  if (
    !beingTyped ||
    bare.length < MIN_COMPLETED_LENGTH ||
    NEVER_COMPLETED.has(bare)
  ) {
    return word;
  }
  const completions = WORD_LIST.filter(([, forms]) =>
    forms[0].startsWith(bare)
  );
  return completions.length === 1 ? completions[0][0] : word;
}

const names = (list: readonly string[]) =>
  new RegExp(String.raw`(?:^|\s)(?:${list.join('|')})(?=\s|$)`);
const WEEKDAY = names(Object.keys(WEEKDAYS));
const MONTH = names(Object.keys(MONTHS));
const NAMED_DAY = names(['today', 'tomorrow', 'yesterday']);
const DAY_OFFSET = names(['days?', 'week', 'month', 'year']);

export function isRussianInput(input: string): boolean {
  return CYRILLIC.test(input);
}

/**
 * The English for a Russian date, or `input` itself when any word of it is not
 * one: the parsers look for a known word anywhere in the text, so half-read
 * "в прошлую пятницу" would offer the coming one.
 */
export function readRussianInput(input: string): string {
  if (!isRussianInput(input)) return input;
  const text = PHRASES.reduce(
    (read, [phrase, english]) => read.replace(phrase, english),
    input.trim().toLowerCase()
  );
  const words = text.trim().split(/\s+/);
  const last = words.length - 1;
  const english = words
    .map((word, index) => englishWord(word, index === last))
    .join(' ')
    // "через неделю" has no number of its own.
    .replace(/^через (?=[a-z])/, 'in 1 ')
    .replace(/^через(?= |$)/, 'in')
    .replace(/^month$/, '1 month');

  if (isRussianInput(english)) return input;
  const namesDay =
    WEEKDAY.test(english) || MONTH.test(english) || NAMED_DAY.test(english);
  // No parser adds "a week from Friday" up.
  if (namesDay && DAY_OFFSET.test(english)) return input;
  // "пятница 25 декабря" is the 25th; the parsers would stop at Friday.
  return MONTH.test(english) ? english.replace(WEEKDAY, '').trim() : english;
}
