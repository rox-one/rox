import Crm from '@icon/system/regular/buildings.svg';
import Calendar from '@icon/system/regular/calendar-blank.svg';
import Chat from '@icon/system/regular/chats-circle.svg';
import Mail from '@icon/system/regular/envelope.svg';
import Document from '@icon/system/regular/file-text.svg';
import Drive from '@icon/system/regular/folder-simple.svg';
import Settings from '@icon/system/regular/gear.svg';
import Home from '@icon/system/regular/house.svg';
import Tasks from '@icon/system/regular/list-checks.svg';
import Search from '@icon/system/regular/magnifying-glass.svg';
import Feed from '@icon/system/regular/newspaper.svg';
import Call from '@icon/system/regular/phone-call.svg';
import Connections from '@icon/system/regular/plug.svg';
import Extensions from '@icon/system/regular/puzzle-piece.svg';
import Navigation from '@icon/system/regular/sidebar-simple.svg';
import Agents from '@icon/system/regular/sparkle.svg';
import KnowledgeBase from '@phosphor/books.svg';
import type { Component, JSX } from 'solid-js';
import { Dynamic } from 'solid-js/web';
import type { ChangeArea } from '../core/changelog';

/** The icons the app's own menu shows for these areas. */
const ICONS: Record<
  ChangeArea,
  Component<JSX.SvgSVGAttributes<SVGSVGElement>>
> = {
  Главная: Home,
  Почта: Mail,
  Чат: Chat,
  Документы: Document,
  Задачи: Tasks,
  Календарь: Calendar,
  Звонки: Call,
  CRM: Crm,
  Диск: Drive,
  'База знаний': KnowledgeBase,
  Агенты: Agents,
  'Навыки и расширения': Extensions,
  Поиск: Search,
  Лента: Feed,
  Подключения: Connections,
  Настройки: Settings,
  Навигация: Navigation,
};

/** Decorative: the name of the area stands beside it. */
export function AreaIcon(props: { area: ChangeArea }) {
  return (
    <Dynamic
      component={ICONS[props.area]}
      width={16}
      height={16}
      aria-hidden="true"
    />
  );
}
