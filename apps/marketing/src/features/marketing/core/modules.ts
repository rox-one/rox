import { OPEN } from './availability';
import type { SiteIconName } from './site-links';

/** The parts of Rox that the home page shows as working cards, in order. */
export const MODULES = [
  {
    id: 'agent',
    icon: 'agent',
    title: 'ИИ',
    text: 'Поручите работу словами. Агент покажет каждый шаг и вернёт готовый документ, задачу или запись.',
    href: '/agents',
  },
  {
    id: 'mail',
    icon: 'mail',
    title: 'Почта',
    text: OPEN.roxMail
      ? 'Личный адрес имя@rox.one каждому, бесплатно навсегда. Ящики Gmail в том же окне.'
      : 'Ящики Gmail в одном окне. Скоро у каждого будет адрес имя@rox.one, бесплатно навсегда.',
    href: '/email',
  },
  {
    id: 'task',
    icon: 'task',
    title: 'Задачи',
    text: 'Список, проекты и открытая карточка рядом. Исполнителем может быть человек или агент.',
    href: '/tasks',
  },
  {
    id: 'call',
    icon: 'call',
    title: 'Звонки',
    text: OPEN.callNotes
      ? 'По ссылке и для гостей без аккаунта. Расшифровка в реальном времени и итоги после встречи, бесплатно навсегда.'
      : 'Видеозвонки по ссылке, в том числе для гостей без аккаунта. Бесплатно навсегда, расшифровка и итоги скоро.',
    href: '/calls',
  },
  {
    id: 'chat',
    icon: 'chat',
    title: 'Чаты',
    text: 'Каналы и личные сообщения, где агент отвечает рядом с людьми.',
    href: '/channels',
  },
  {
    id: 'doc',
    icon: 'doc',
    title: 'Документы',
    text: 'Пишите вместе, комментируйте и упоминайте задачи, письма и людей.',
    href: '/documents',
  },
  {
    id: 'note',
    icon: 'note',
    title: 'Заметки',
    text: 'Вложенная структура, таблицы внутри пунктов, метки и граф связей.',
    href: '/documents',
  },
  {
    id: 'database',
    icon: 'database',
    title: 'Базы данных',
    text: 'Одни и те же записи таблицей, доской или на хронологии.',
    href: '/databases',
  },
  {
    id: 'crm',
    icon: 'crm',
    title: 'CRM',
    text: 'Сделки двигаются по этапам, а письма и звонки остаются в карточке клиента.',
    href: '/crm',
  },
  {
    id: 'table',
    icon: 'table',
    title: 'Таблицы',
    text: 'Умные таблицы, похожие на Excel: формулы, автоматизация и встроенный ИИ.',
    href: '/spreadsheets',
  },
  {
    id: 'canvas',
    icon: 'canvas',
    title: 'Доски',
    text: 'Схемы и наброски, которые рисуют вместе.',
    href: '/canvas',
  },
  {
    id: 'drive',
    icon: 'drive',
    title: 'Диск',
    text: '1 ТБ каждому, бесплатно навсегда. Файлы и папки команды с одним поиском.',
    href: '/drive',
  },
  {
    id: 'routine',
    icon: 'routine',
    title: 'Сценарии',
    text: OPEN.routineRuns
      ? '10 000 автоматизаций в месяц каждому бесплатно: по расписанию, письму или сообщению.'
      : 'Работа запускается сама: по расписанию, письму или сообщению в канале.',
    href: '/routines',
  },
  {
    id: 'calendar',
    icon: 'calendar',
    title: 'Календарь',
    text: 'Гость выбирает свободное время, встреча появляется у вас.',
    href: '/calendar',
  },
] as const satisfies readonly {
  id: string;
  icon: SiteIconName;
  title: string;
  text: string;
  href: string;
}[];

export type ModuleId = (typeof MODULES)[number]['id'];
