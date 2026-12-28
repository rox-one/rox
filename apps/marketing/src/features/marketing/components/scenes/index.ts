import type { Component } from 'solid-js';
import type { ModuleId } from '../../core/modules';
import { AgentScene } from './AgentScene';
import { BoardScene } from './BoardScene';
import { CalendarScene } from './CalendarScene';
import { CallScene } from './CallScene';
import { ChatScene } from './ChatScene';
import { CrmScene } from './CrmScene';
import { DatabaseScene } from './DatabaseScene';
import { DocumentScene } from './DocumentScene';
import { DriveScene } from './DriveScene';
import { FormScene } from './FormScene';
import { MailScene } from './MailScene';
import { NoteScene } from './NoteScene';
import { RoutineScene } from './RoutineScene';
import { SheetScene } from './SheetScene';
import { TaskScene } from './TaskScene';

export const SCENES: Record<ModuleId, Component> = {
  agent: AgentScene,
  calendar: CalendarScene,
  call: CallScene,
  canvas: BoardScene,
  chat: ChatScene,
  crm: CrmScene,
  database: DatabaseScene,
  doc: DocumentScene,
  drive: DriveScene,
  form: FormScene,
  mail: MailScene,
  note: NoteScene,
  routine: RoutineScene,
  table: SheetScene,
  task: TaskScene,
};
