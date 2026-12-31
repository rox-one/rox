import type { Component } from 'solid-js';
import type { ModuleId } from '../../../core/modules';
import * as agents from './agents';
import * as talk from './talk';
import * as work from './work';

/** The other scenes of every card, in the order of SCENE_TITLES. */
export const STORIES: Record<ModuleId, readonly Component[]> = {
  agent: [
    agents.ChooseStory,
    agents.CrewStory,
    agents.DeskStory,
    agents.TerminalStory,
    agents.SourcesStory,
    agents.TeamStory,
    agents.PassportStory,
    agents.DuelStory,
    agents.LayersStory,
  ],
  calendar: [talk.CommonHourStory, talk.BookingStory],
  call: [talk.GuestStory, talk.ScreenStory],
  canvas: [work.LiveBlockStory, work.SketchStory],
  chat: [talk.RecapStory, talk.AccessStory, talk.PollStory],
  crm: [work.NewClientStory, work.SilentClientsStory],
  database: [work.FillStory, work.RelationsStory],
  doc: [work.CommentStory, work.VersionsStory],
  drive: [talk.RolesStory, talk.AttachmentStory],
  form: [work.ConditionStory, work.FormMeetingStory],
  mail: [talk.DraftStory, talk.FocusStory, talk.LaterStory],
  note: [work.MarkdownStory, work.MentionStory],
  routine: [work.WordsStory, work.RunsStory],
  table: [work.ChartStory, work.AskCellsStory],
  task: [work.FromMailStory, work.AgentTaskStory, work.TaskHourStory],
};

/** A document shared in a channel; the guide on mentions shows it too. */
export const CHANNEL_DOCUMENT_STORY = talk.AccessStory;
