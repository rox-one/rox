import type { Component } from 'solid-js';
import type { ModuleId } from '../../core/modules';
import * as collaboration from './catalog/collaboration';
import * as contract from './catalog/contract';
import * as conversations from './catalog/conversations';
import * as planning from './catalog/planning';
import * as records from './catalog/records';

/** The prerenderer draws every section. The browser imports only nearby ones. */
export const SCENES: Record<ModuleId, Component> = {
  ...conversations,
  ...contract,
  ...collaboration,
  ...records,
  ...planning,
};
