import type { PartialDictionary } from '../dictionary';
import { ruExtensionNamespaces } from './extensions/ru';
import accessRequests from './ru/access-requests';
import accountManager from './ru/account-manager';
import actionFields from './ru/action-fields';
import activity from './ru/activity';
import activityYou from './ru/activity-you';
import agentAssignee from './ru/agent-assignee';
import agentAutoArchive from './ru/agent-auto-archive';
import agentCards from './ru/agent-cards';
import agentChip from './ru/agent-chip';
import agentControls from './ru/agent-controls';
import agentCreator from './ru/agent-creator';
import agentEvidence from './ru/agent-evidence';
import agentInteractions from './ru/agent-interactions';
import agentNavigation from './ru/agent-navigation';
import agentNotificationSettings from './ru/agent-notification-settings';
import agentObjectAccess from './ru/agent-object-access';
import agentOrigin from './ru/agent-origin';
import agentPermissions from './ru/agent-permissions';
import agentPermissionsChat from './ru/agent-permissions-chat';
import agentRequests from './ru/agent-requests';
import agentReviews from './ru/agent-reviews';
import agentScreen from './ru/agent-screen';
import agentSession from './ru/agent-session';
import agentSessionLoad from './ru/agent-session-load';
import agentSetup from './ru/agent-setup';
import agentToolWording from './ru/agent-tool-wording';
import agentUi from './ru/agent-ui';
import agentWork from './ru/agent-work';
import agentsView from './ru/agents-view';
import aiStudio from './ru/ai-studio';
import aiToolRows from './ru/ai-tool-rows';
import aiUsage from './ru/ai-usage';
import appMessages from './ru/app-messages';
import appearance from './ru/appearance';
import artifacts from './ru/artifacts';
import bookingPage from './ru/booking-page';
import botBrowser from './ru/bot-browser';
import botInitiative from './ru/bot-initiative';
import botComputer from './ru/bot-computer';
import botProfile from './ru/bot-profile';
import botProposals from './ru/bot-proposals';
import botScenarios from './ru/bot-scenarios';
import botSchedule from './ru/bot-schedule';
import botSpend from './ru/bot-spend';
import calendar from './ru/calendar';
import calendarExtra from './ru/calendar-extra';
import calendarPrompt from './ru/calendar-prompt';
import callControls from './ru/call-controls';
import calls from './ru/calls';
import callsView from './ru/calls-view';
import canvasEditor from './ru/canvas-editor';
import changesView from './ru/changes-view';
import channelComposer from './ru/channel-composer';
import channelLabels from './ru/channel-labels';
import channelNotificationStacks from './ru/channel-notification-stacks';
import channelPins from './ru/channel-pins';
import channelSections from './ru/channel-sections';
import channelUi from './ru/channel-ui';
import channelView from './ru/channel-view';
import channelsUi from './ru/channels-ui';
import chatTools from './ru/chat-tools';
import codexConnection from './ru/codex-connection';
import commandMenu from './ru/command-menu';
import commands from './ru/commands';
import common from './ru/common';
import computers from './ru/computers';
import connectorCallback from './ru/connector-callback';
import connectorImport from './ru/connector-import';
import connectorRemoval from './ru/connector-removal';
import contacts from './ru/contacts';
import create from './ru/create';
import crm from './ru/crm';
import crmExtra from './ru/crm-extra';
import crmRecord from './ru/crm-record';
import crmTools from './ru/crm-tools';
import dailyBrief from './ru/daily-brief';
import databaseAnswers from './ru/database-answers';
import databaseEditor from './ru/database-editor';
import databaseView from './ru/database-view';
import dateWords from './ru/date-words';
import desktopSignIn from './ru/desktop-sign-in';
import deviceSignIn from './ru/device-sign-in';
import dictation from './ru/dictation';
import documentEditor from './ru/document-editor';
import documentLoading from './ru/document-loading';
import documentPreview from './ru/document-preview';
import drive from './ru/drive';
import emailAccounts from './ru/email-accounts';
import emailConnect from './ru/email-connect';
import emailEmpty from './ru/email-empty';
import emailMessage from './ru/email-message';
import emailReminder from './ru/email-reminder';
import emailThread from './ru/email-thread';
import emailViews from './ru/email-views';
import emptyLists from './ru/empty-lists';
import entityActions from './ru/entity-actions';
import entityIcons from './ru/entity-icons';
import examples from './ru/examples';
import extensionGuide from './ru/extension-guide';
import externalChat from './ru/external-chat';
import externalConversation from './ru/external-conversation';
import feed from './ru/feed';
import feedCategories from './ru/feed-categories';
import fileViewers from './ru/file-viewers';
import formEditor from './ru/form-editor';
import githubConnect from './ru/github-connect';
import gtmInvites from './ru/gtm-invites';
import home from './ru/home';
import homeWidgets from './ru/home-widgets';
import imap from './ru/imap';
import importJobs from './ru/import-jobs';
import inboxLink from './ru/inbox-link';
import inboxLinkReturn from './ru/inbox-link-return';
import itemLists from './ru/item-lists';
import kb from './ru/kb';
import livingProfile from './ru/living-profile';
import localRuntime from './ru/local-runtime';
import mailCompose from './ru/mail-compose';
import mailImport from './ru/mail-import';
import mailView from './ru/mail-view';
import markdownEditor from './ru/markdown-editor';
import markdownImage from './ru/markdown-image';
import meetings from './ru/meetings';
import mercuryTheme from './ru/mercury-theme';
import messageActions from './ru/message-actions';
import messengerBots from './ru/messenger-bots';
import mobile from './ru/mobile';
import mobileOnboarding from './ru/mobile-onboarding';
import modelPicker from './ru/model-picker';
import myBots from './ru/my-bots';
import nav from './ru/nav';
import noteEditor from './ru/note-editor';
import notificationSnooze from './ru/notification-snooze';
import notificationText from './ru/notification-text';
import notificationsInbox from './ru/notifications-inbox';
import officeTools from './ru/office-tools';
import onboardingPlans from './ru/onboarding-plans';
import onboardingSteps from './ru/onboarding-steps';
import passwords from './ru/passwords';
import planRaise from './ru/plan-raise';
import prPage from './ru/pr-page';
import presentationEditor from './ru/presentation-editor';
import presentationShapes from './ru/presentation-shapes';
import promptBlock from './ru/prompt-block';
import propertyPopover from './ru/property-popover';
import quickCreate from './ru/quick-create';
import reconnectPrompt from './ru/reconnect-prompt';
import reviewsView from './ru/reviews-view';
import routineCatalog from './ru/routine-catalog';
import routineDrafts from './ru/routine-drafts';
import routineFilters from './ru/routine-filters';
import routineMenu from './ru/routine-menu';
import routineRunLimit from './ru/routine-run-limit';
import routineSuggestions from './ru/routine-suggestions';
import routineTemplates from './ru/routine-templates';
import routinesList from './ru/routines-list';
import routinesUi from './ru/routines-ui';
import roxAccount from './ru/rox-account';
import runtimeSharing from './ru/runtime-sharing';
import savedViews from './ru/saved-views';
import scheduling from './ru/scheduling';
import schedulingExtra from './ru/scheduling-extra';
import searchFilters from './ru/search-filters';
import searchOperators from './ru/search-operators';
import searchResults from './ru/search-results';
import sectionQuick from './ru/section-quick';
import settingsAccount from './ru/settings-account';
import settingsAgents from './ru/settings-agents';
import settingsApiKeys from './ru/settings-api-keys';
import settingsAppearance from './ru/settings-appearance';
import settingsBilling from './ru/settings-billing';
import settingsBots from './ru/settings-bots';
import settingsDownloads from './ru/settings-downloads';
import settingsEmail from './ru/settings-email';
import settingsIntegrations from './ru/settings-integrations';
import settingsLanguage from './ru/settings-language';
import settingsMachines from './ru/settings-machines';
import settingsMail from './ru/settings-mail';
import settingsNativeApp from './ru/settings-native-app';
import settingsNav from './ru/settings-nav';
import settingsNavigation from './ru/settings-navigation';
import settingsNotifications from './ru/settings-notifications';
import settingsPaywall from './ru/settings-paywall';
import settingsPlans from './ru/settings-plans';
import settingsRelay from './ru/settings-relay';
import settingsRoxMailbox from './ru/settings-rox-mailbox';
import settingsSearch from './ru/settings-search';
import settingsShortcuts from './ru/settings-shortcuts';
import settingsSignature from './ru/settings-signature';
import settingsTags from './ru/settings-tags';
import settingsTasks from './ru/settings-tasks';
import settingsTeam from './ru/settings-team';
import settingsUsage from './ru/settings-usage';
import sharingBulk from './ru/sharing-bulk';
import signIn from './ru/sign-in';
import skills from './ru/skills';
import slashMenu from './ru/slash-menu';
import smallPages from './ru/small-pages';
import splitMenu from './ru/split-menu';
import spreadsheetEditor from './ru/spreadsheet-editor';
import spreadsheetMessages from './ru/spreadsheet-messages';
import statusAndImport from './ru/status-and-import';
import subRoutines from './ru/sub-routines';
import suggestions from './ru/suggestions';
import supportDesk from './ru/support-desk';
import syncedBlock from './ru/synced-block';
import tabs from './ru/tabs';
import taskDates from './ru/task-dates';
import taskPlan from './ru/task-plan';
import taskProperties from './ru/task-properties';
import tasksProjects from './ru/tasks-projects';
import tasksView from './ru/tasks-view';
import teamAgents from './ru/team-agents';
import teamBotLimits from './ru/team-bot-limits';
import teamConsumption from './ru/team-consumption';
import teamInvites from './ru/team-invites';
import teamJoin from './ru/team-join';
import teamMembers from './ru/team-members';
import teammatePeople from './ru/teammate-people';
import teammateSidebar from './ru/teammate-sidebar';
import themeNames from './ru/theme-names';
import timeTracking from './ru/time-tracking';
import tokenUsage from './ru/token-usage';
import tutorials from './ru/tutorials';
import uiControls from './ru/ui-controls';
import unsentEdits from './ru/unsent-edits';
import userCard from './ru/user-card';
import video from './ru/video';
import viewMenus from './ru/view-menus';
import workConnections from './ru/work-connections';
import workspaceLayouts from './ru/workspace-layouts';
export default {
  accessRequests,
  agentReviews,
  appMessages,
  callControls,
  canvasEditor,
  chatTools,
  crmTools,
  databaseView,
  dateWords,
  documentEditor,
  documentPreview,
  emailReminder,
  emailMessage,
  crmExtra,
  emptyLists,
  fileViewers,
  formEditor,
  gtmInvites,
  inboxLink,
  inboxLinkReturn,
  itemLists,
  mobileOnboarding,
  noteEditor,
  notificationSnooze,
  officeTools,
  presentationEditor,
  presentationShapes,
  quickCreate,
  schedulingExtra,
  calendarExtra,
  meetings,
  mailCompose,
  mailView,
  agentUi,
  aiStudio,
  channelUi,
  channelView,
  routinesUi,
  routineCatalog,
  connectorImport,
  channelsUi,
  extensionGuide,
  externalChat,
  externalConversation,
  messengerBots,
  feed,
  feedCategories,
  changesView,
  reviewsView,
  accountManager,
  actionFields,
  activity,
  activityYou,
  agentAssignee,
  agentAutoArchive,
  agentCards,
  agentControls,
  agentCreator,
  agentEvidence,
  agentNavigation,
  agentNotificationSettings,
  agentRequests,
  agentSessionLoad,
  agentsView,
  agentScreen,
  agentSession,
  agentToolWording,
  agentInteractions,
  agentChip,
  agentPermissions,
  agentPermissionsChat,
  agentOrigin,
  agentSetup,
  agentWork,
  aiToolRows,
  aiUsage,
  appearance,
  bookingPage,
  botProposals,
  botBrowser,
  botInitiative,
  botComputer,
  botProfile,
  botScenarios,
  botSchedule,
  botSpend,
  calendar,
  calendarPrompt,
  reconnectPrompt,
  calls,
  callsView,
  channelComposer,
  channelLabels,
  channelNotificationStacks,
  channelPins,
  sectionQuick,
  channelSections,
  commandMenu,
  commands,
  common,
  computers,
  connectorCallback,
  connectorRemoval,
  create,
  contacts,
  sharingBulk,
  smallPages,
  spreadsheetEditor,
  spreadsheetMessages,
  statusAndImport,
  supportDesk,
  crm,
  crmRecord,
  dailyBrief,
  databaseAnswers,
  databaseEditor,
  dictation,
  documentLoading,
  drive,
  emailAccounts,
  emailConnect,
  emailEmpty,
  emailThread,
  emailViews,
  entityActions,
  examples,
  livingProfile,
  entityIcons,
  githubConnect,
  home,
  homeWidgets,
  imap,
  importJobs,
  kb,
  localRuntime,
  mailImport,
  markdownEditor,
  messageActions,
  mobile,
  myBots,
  nav,
  settingsAccount,
  settingsApiKeys,
  settingsAppearance,
  mercuryTheme,
  settingsMachines,
  settingsMail,
  settingsNavigation,
  settingsNotifications,
  settingsPaywall,
  onboardingPlans,
  onboardingSteps,
  settingsPlans,
  settingsRelay,
  settingsRoxMailbox,
  settingsSearch,
  settingsShortcuts,
  settingsSignature,
  settingsTags,
  settingsTeam,
  settingsUsage,
  syncedBlock,
  notificationText,
  notificationsInbox,
  passwords,
  planRaise,
  promptBlock,
  prPage,
  routineDrafts,
  routineFilters,
  routineMenu,
  routineRunLimit,
  routinesList,
  routineSuggestions,
  routineTemplates,
  roxAccount,
  runtimeSharing,
  scheduling,
  searchFilters,
  searchOperators,
  searchResults,
  agentObjectAccess,
  settingsAgents,
  modelPicker,
  codexConnection,
  desktopSignIn,
  deviceSignIn,
  settingsBots,
  settingsBilling,
  settingsDownloads,
  settingsEmail,
  settingsIntegrations,
  settingsLanguage,
  settingsNativeApp,
  settingsNav,
  settingsTasks,
  signIn,
  skills,
  splitMenu,
  subRoutines,
  taskPlan,
  suggestions,
  tabs,
  taskDates,
  teamAgents,
  teamBotLimits,
  teamConsumption,
  teamInvites,
  tokenUsage,
  teamJoin,
  teammatePeople,
  teammateSidebar,
  teamMembers,
  themeNames,
  timeTracking,
  tutorials,
  uiControls,
  unsentEdits,
  userCard,
  video,
  viewMenus,
  workConnections,
  workspaceLayouts,
  ...ruExtensionNamespaces,
  savedViews,
  taskProperties,
  tasksProjects,
  tasksView,
  artifacts,
  markdownImage,
  propertyPopover,
  slashMenu,
} satisfies PartialDictionary;
