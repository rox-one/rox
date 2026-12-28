import type { ProductId } from './content';

/**
 * A worked example for every product. All data in them is made up, and the page
 * says so above each one.
 */

const benchmarking = `
<div class="split">
  <div>
    <h3>Задание</h3>
    <p>Извлечь срок оплаты и привести цитату, которая его подтверждает.</p>
    <blockquote>4.2. Заказчик оплачивает работы <mark>в течение 15 банковских дней</mark> с даты подписания акта.</blockquote>
  </div>
  <div>
    <h3>Ответы</h3>
    <ul class="answers">
      <li><b>Модель А</b><span>15 банковских дней. Пункт 4.2: «в течение 15 банковских дней с даты подписания акта»</span><em class="good">Принят</em></li>
      <li><b>Модель Б</b><span>15 дней</span><em class="bad">Не принят: срок назван неточно, цитаты нет</em></li>
    </ul>
  </div>
</div>
<p class="note">Оба ответа похожи на правильные. Разницу видно, потому что критерий записан до запуска.</p>`;

const statistics = `
<div class="scroll" tabindex="0" role="region" aria-label="Пример сводки">
<table>
  <thead><tr><th scope="col">Класс задач</th><th scope="col">Первый запуск</th><th scope="col">Вернулись</th><th scope="col">Завершили</th></tr></thead>
  <tbody>
    <tr><th scope="row">Данные из доку&shy;ментов</th><td><i style="--w:62%"></i>620</td><td><i style="--w:41%"></i>410</td><td><i style="--w:37%"></i>370</td></tr>
    <tr><th scope="row">Кар&shy;тинки для постов</th><td><i style="--w:94%"></i>940</td><td><i style="--w:9%"></i>90</td><td><i style="--w:7%"></i>70</td></tr>
    <tr><th scope="row">Пере&shy;воды дого&shy;воров</th><td colspan="3" class="hidden-row">Скрыто: слишком мало людей</td></tr>
  </tbody>
</table>
</div>
<p class="note">Картинки пробовали чаще, но вернулись к ним немногие. Для следующей интеграции документы здесь интереснее.</p>`;

const labs = `
<h3>Помогает ли новый способ извлечения полей?</h3>
<div class="split">
  <div><h4>Сейчас</h4><p>Прежний обработчик, 100 разрешённых документов, разметка сделана вручную.</p></div>
  <div><h4>Вариант</h4><p>Новый способ на тех же документах с той же разметкой.</p></div>
</div>
<ol class="checks">
  <li>Версии обоих вариантов сохранены</li>
  <li>Ошибки просмотрены по одной, а не только посчитаны</li>
  <li>В стоимость вошли повторы и ручные правки</li>
</ol>
<p class="note">Процесс меняют, когда все три пункта выполнены и вариант прошёл заранее записанный критерий.</p>`;

export const LESSON_NOTES = [
  'Обсудили запуск. Тестирование не закончено.',
  'Решили запускать 14 марта, если до 10 марта закроем все критические ошибки.',
  'Обещаем клиентам скидку 20 %? Уточнить у финансов.',
  'Поддержка пишет письмо клиентам, черновик к пятнице.',
  'Кто-то предложил отказаться от старой версии.',
];

const academy = `
<h3>Соберите решения и поручения встречи</h3>
<p>Попросите ИИ выписать из заметок решения и поручения. У каждого пункта должен быть номер строки, на которой он основан.</p>
<pre id="lesson">${LESSON_NOTES.map((line, index) => `${index + 1}. ${line}`).join('\n')}</pre>
<p><button type="button" class="button" data-copy="lesson">Скопировать заметки</button></p>
<details>
  <summary>Проверить себя</summary>
  <h4>Решение одно, строка 2</h4>
  <p>Запуск 14 марта при условии, что критические ошибки закроют до 10 марта.</p>
  <h4>Поручение одно, строка 4</h4>
  <p>Поддержка пишет письмо клиентам, черновик к пятнице. Стоит уточнить, кто именно и к какой пятнице.</p>
  <h4>Остальное в список не входит</h4>
  <p>Строка 1 описывает положение дел. Скидка в строке 3 осталась вопросом, отказ от старой версии в строке 5 остался предложением.</p>
  <h4>Частые ошибки</h4>
  <ul>
    <li>«Запуск 14 марта» без условия. Это ошибка извлечения: часть строки потеряна.</li>
    <li>«Клиенты получат скидку 20 %». Это неверный вывод: в заметках стоит вопрос.</li>
  </ul>
  <h4>Как исправить инструкцию</h4>
  <p>«Выписывай только решения и поручения. Условие решения указывай вместе с ним. Вопросы и предложения вынеси отдельно. У каждого пункта ставь номер строки».</p>
</details>`;

/** Start and length of each step, in percent of the whole run. */
const TRACE: {
  name: string;
  note: string;
  at: number;
  long: number;
  bad?: true;
}[] = [
  { name: 'Поручение', note: 'Сводка по выгрузке задач', at: 0, long: 100 },
  { name: 'Модель', note: 'Выбрала чтение файла', at: 2, long: 18 },
  {
    name: 'Чтение файла',
    note: 'Ошибка: формат даты не распознан',
    at: 20,
    long: 9,
    bad: true,
  },
  { name: 'Модель', note: 'Продолжила без дат', at: 29, long: 46 },
  {
    name: 'Приёмка',
    note: 'Не принято: сроки задач не подтверждены',
    at: 75,
    long: 25,
    bad: true,
  },
];

const observability = `
<ol class="trace">${TRACE.map(
  (step) =>
    `<li${step.bad ? ' class="bad"' : ''}><b>${step.name}</b><span>${step.note}</span><i style="--at:${step.at}%;--long:${step.long}%"></i></li>`
).join('')}</ol>
<p class="note">Не принят последний шаг, но причина в третьем. Исправляют чтение дат, затем повторяют запуск на той же выгрузке.</p>`;

export const PROFILE_FIELDS = [
  {
    title: 'Стиль ответа',
    value: 'Кратко, технически, со ссылками на источники',
    source: 'Подтверждено в настройках',
    on: true,
  },
  {
    title: 'Текущий проект',
    value: 'Переезд магазина на новую оплату',
    source: 'Из выгрузки задач',
    on: true,
  },
  {
    title: 'Город',
    value: 'Казань',
    source: 'Из выгрузки календаря',
    on: false,
  },
];

const profile = `
<div class="split">
  <fieldset>
    <legend>Записи профиля</legend>
    ${PROFILE_FIELDS.map(
      (field, index) => `
    <label><input type="checkbox" data-field="${index}"${field.on ? ' checked' : ''}><span><b>${field.title}</b>${field.value}<small>${field.source}</small></span></label>`
    ).join('')}
  </fieldset>
  <div>
    <h3>Агент получит</h3>
    <p class="count" role="status">Записей: ${PROFILE_FIELDS.filter((field) => field.on).length} из ${PROFILE_FIELDS.length}</p>
    <ul class="given">${PROFILE_FIELDS.map(
      (field, index) =>
        `<li data-given="${index}"${field.on ? '' : ' hidden'}><b>${field.title}</b>${field.value}</li>`
    ).join(
      ''
    )}<li data-none hidden>Ничего. Все записи останутся у вас.</li></ul>
  </div>
</div>
<p class="note needs-script">Снимите отметку, и запись исчезнет из того, что видит агент.</p>`;

export const EXAMPLES: Record<ProductId, string> = {
  benchmarking,
  statistics,
  labs,
  academy,
  observability,
  profile,
};

/** Shown instead of the usual caption where the example is a task to do. */
export const EXAMPLE_TITLES: Partial<Record<ProductId, string>> = {
  academy: 'Первое задание, на 10 минут',
};
