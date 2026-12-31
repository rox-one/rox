import type { ModuleId } from '../../core/modules';

/** Scenes that only the product pages show; the home page never loads them. */
const PAGE_SCENE_IDS = [
  'code',
  'connect',
  'review',
  'skill',
  'snippet',
  'week',
] as const;

export type PageSceneId = (typeof PAGE_SCENE_IDS)[number];
export type SceneId = ModuleId | PageSceneId;

export const isPageScene = (id: SceneId): id is PageSceneId =>
  PAGE_SCENE_IDS.some((item) => item === id);

/** What the scenes of one card show, in the order of SCENES and STORIES. The
    first is the prerendered one. */
export const SCENE_TITLES: Record<ModuleId, readonly [string, ...string[]]> = {
  agent: [
    'Модель в центре',
    'Выбор агента',
    'Бригада',
    'Кто сейчас работает',
    'Терминал',
    'Ответ с источниками',
    'Люди и агенты вместе',
    'Агент и harness Rox',
    'Два ответа',
    'Агенты, модель и данные',
  ],
  calendar: ['Неделя', 'Когда свободны все', 'Запись по ссылке'],
  call: ['Созвон', 'Гость по ссылке', 'Показ экрана'],
  canvas: ['Доска', 'Живые задачи', 'Набросок'],
  chat: ['Каналы', 'Итог ветки', 'Доступ к документу', 'Опрос'],
  crm: ['Сделки', 'Новый клиент', 'Кому не ответили'],
  database: ['База', 'Агент заполняет столбец', 'Связи записи'],
  doc: ['Общий текст', 'Комментарии', 'История версий'],
  drive: ['Файлы', 'Доступ к папке', 'Файлы из чатов'],
  form: ['Форма', 'Условия', 'Встреча после ответов'],
  mail: ['Входящие', 'Черновик ответа', 'Важное отдельно', 'Напомнить позже'],
  note: ['Заметки', 'Разметка при наборе', 'Живые упоминания'],
  routine: ['Автоматизация', 'Описание словами', 'История запусков'],
  table: ['Таблица', 'Диаграмма', 'Вопрос по ячейкам'],
  task: ['Задачи', 'Из письма', 'Задача для агента', 'Время на работу'],
};
