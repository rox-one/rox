import { t } from '@app/lib/i18n';
import type { ControlProblem } from './browser-control';

/** What a bot works on while its owner can watch. */
export type Machine = 'browser' | 'computer';

/** The words that differ between a bot's browser and its computer. */
export type MachineWords = {
  title(name: string): string;
  /** Names the frame with the live screen. */
  screen(name: string): string;
  open(): string;
  rowOpen(name: string): string;
  rowHeld(): string;
  loading(): string;
  loadFailed(): string;
  closed(): string;
  closedHint(): string;
  takeDescription(name: string): string;
  leaveQuestion(): string;
  leaveDescription(): string;
  closeMachine(): string;
  closeQuestion(): string;
  closeDescription(name: string): string;
  keepOpen(): string;
  problem(problem: ControlProblem): string;
};

const BROWSER: MachineWords = {
  title: (name) => t('botBrowser.title', { name }),
  screen: (name) => t('botBrowser.screen', { name }),
  open: () => t('botBrowser.open'),
  rowOpen: (name) => t('botBrowser.rowOpen', { name }),
  rowHeld: () => t('botBrowser.rowHeld'),
  loading: () => t('botBrowser.loading'),
  loadFailed: () => t('botBrowser.loadFailed'),
  closed: () => t('botBrowser.closed'),
  closedHint: () => t('botBrowser.closedHint'),
  takeDescription: (name) => t('botBrowser.takeDescription', { name }),
  leaveQuestion: () => t('botBrowser.leaveQuestion'),
  leaveDescription: () => t('botBrowser.leaveDescription'),
  closeMachine: () => t('botBrowser.closeBrowser'),
  closeQuestion: () => t('botBrowser.closeQuestion'),
  closeDescription: (name) => t('botBrowser.closeDescription', { name }),
  keepOpen: () => t('botBrowser.keepOpen'),
  problem: (problem) => t(`botBrowser.problem_${problem}`),
};

const COMPUTER: MachineWords = {
  title: (name) => t('botComputer.title', { name }),
  screen: (name) => t('botComputer.screen', { name }),
  open: () => t('botComputer.open'),
  rowOpen: (name) => t('botComputer.rowOpen', { name }),
  rowHeld: () => t('botComputer.rowHeld'),
  loading: () => t('botComputer.loading'),
  loadFailed: () => t('botComputer.loadFailed'),
  closed: () => t('botComputer.closed'),
  closedHint: () => t('botComputer.closedHint'),
  takeDescription: (name) => t('botComputer.takeDescription', { name }),
  leaveQuestion: () => t('botComputer.leaveQuestion'),
  leaveDescription: () => t('botComputer.leaveDescription'),
  closeMachine: () => t('botComputer.turnOff'),
  closeQuestion: () => t('botComputer.turnOffQuestion'),
  closeDescription: (name) => t('botComputer.turnOffDescription', { name }),
  keepOpen: () => t('botComputer.keepOn'),
  problem: (problem) => {
    if (problem === 'take') return t('botBrowser.problem_take');
    if (problem === 'close') return t('botComputer.problem_close');
    return t('botComputer.problem_handBack');
  },
};

export function machineWords(machine: Machine): MachineWords {
  return machine === 'computer' ? COMPUTER : BROWSER;
}
