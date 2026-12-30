export default {
  runWeb: 'Web',
  runServer: 'Server',
  runEither: 'Web or server',
  executor: 'Executor',
  additive: 'Additive',
  exclusive: 'Exclusive',
  qualified: 'Supports qualifiers',
  hasObjectTypes: 'Object types',
  enforced: 'Enforced',
  reserved: 'Reserved',
  props: 'Properties',
  requires: 'Required permissions',
  scopes: 'Scopes',
  fields: 'Fields',
  ops: 'Operations (limit {{limit}})',
  rowLimits: 'Row limit {{rows}}, deadline {{ms}} ms',
  errorBudget: 'Error limit {{limit}} in {{ms}} ms',
  tempTtl: 'Maximum temporary activation duration {{seconds}} s',
  reasons: 'Reasons',
  tabParam: 'Tab parameter',
  providerRequirements:
    'Requires compatibility.requires ["documentProvider"] and documents.read. Editing, creation and import also require documents.write.',
  label_panel: 'Panel',
  summary_panel:
    'A Solid component or declarative view mounted in the rail, a split pane, or an object side panel.',
  rule_panel:
    'Render errors stay inside ExtensionBoundary; rail panels respect the per-profile rail cap.',
  label_objectAction: 'Object Action',
  summary_objectAction:
    'An action item in the context or header menu for declared workspace object types.',
  rule_objectAction:
    'Throws and timeouts charge the package error budget without blocking host menus.',
  label_command: 'Command',
  summary_command:
    'A command palette action invoked by user search or shortcut.',
  rule_command:
    'Removed immediately on disable; handler throws report to health without closing the palette.',
  label_settingsPage: 'Settings Page',
  summary_settingsPage:
    'A custom configuration section rendered inside the package detail view.',
  rule_settingsPage:
    'Isolated inside ExtensionBoundary so package detail actions remain usable.',
  label_chatCard: 'Chat Card',
  summary_chatCard:
    "Interactive or declarative renderer for one of the package's own agentTool results.",
  rule_chatCard:
    'Falls back to the standard tool call summary if the card component throws.',
  label_eventHandler: 'Event Handler',
  summary_eventHandler:
    'At-least-once listener for allowlisted host or session lifecycle events.',
  rule_eventHandler:
    'Handlers must be idempotent by eventId; repeated throws charge the error budget.',
  label_agentTool: 'Agent Tool',
  summary_agentTool:
    'Model-callable tool exposed as ext__<package>__<tool> after schema and capability checks.',
  rule_agentTool:
    'Tools without a server handler report handler_missing in health and are omitted from agent turns.',
  label_backgroundTask: 'Background Task',
  summary_backgroundTask:
    'Periodic server task scheduled every 60 to 86400 seconds under granted capabilities; with runsOn web, a task the package starts on demand through Host.tasks.',
  rule_backgroundTask:
    'Stopped immediately on disable, revocation, expiry, or safe mode.',
  label_executorAdapter: 'Executor Adapter',
  summary_executorAdapter:
    'Exclusive holder for a runtime or resource scheme within a profile.',
  rule_executorAdapter:
    'Requires an online executor advertising the matching accept token and lease verification.',
  label_beforeToolCallAdvisor: 'Before-Tool-Call Advisor',
  summary_beforeToolCallAdvisor:
    'Advisory pre-tool-call hook over redacted call metadata (500 ms ceiling).',
  rule_beforeToolCallAdvisor:
    'Can only narrow or recommend hold; timeouts or throws pass without weakening host policy.',
  label_styleSlot: 'Style Slot',
  summary_styleSlot:
    'Reversible CSS custom-property overrides restricted to --rox-chat-* and --rox-ext-* tokens.',
  rule_styleSlot:
    'Disabling the package restores every modified CSS custom property to its prior value.',
  label_sidebarGroup: 'Sidebar Group',
  summary_sidebarGroup:
    'Projects custom groups and optional bulk actions onto conversations, agents, or tasks sidebars.',
  rule_sidebarGroup:
    'Provider throws are isolated and leave the built-in sidebar grouping intact.',
  label_slot: 'UI Slot',
  summary_slot:
    'Mounts a component or view in one of 27 closed host UI places (additive or exclusive).',
  rule_slot:
    'Exclusive slots render the built-in view while loading or after a render throw; 5 throws in 60s disable that contribution.',
  label_contentTransform: 'Content Transform',
  summary_contentTransform:
    'Declarative list operations (hideWhere, badgeWhere, relabel, sortBy, groupBy) interpreted by the host.',
  rule_contentTransform:
    'No package JS executes; hidden items display a Hidden N notice with a Show toggle, and id violations revert.',
  label_composerSource: 'Composer Source',
  summary_composerSource:
    'Supplies mention rows, slash commands, plus-menu items, or banners to host composer menus.',
  rule_composerSource:
    'Capped at 20 rows and 300 ms; inserted links remain plain Markdown after package removal.',
  label_agentSkill: 'Agent Skill',
  summary_agentSkill:
    'Static Markdown skill (up to 64 KiB) reviewed at consent time and listed to agents.',
  rule_agentSkill:
    'User-authored skills take precedence on name collision; omitted in safe mode.',
  label_agentInstructions: 'Agent Instructions',
  summary_agentInstructions:
    'Static instruction text (up to 2 KiB, 8 KiB per profile) appended for new sessions.',
  rule_agentInstructions:
    'Applies to new sessions only and never overrides host ToolGate decisions.',
  label_mcpServer: 'MCP Server',
  summary_mcpServer:
    'HTTPS remote MCP server routed through a declared remoteMcp connection allowlist.',
  rule_mcpServer:
    'Requires HTTPS and an enabled connection grant; disconnected servers are skipped.',
  label_theme: 'Theme',
  summary_theme:
    'Reversible light or dark theme supplying validated --rox-* CSS custom properties.',
  rule_theme:
    'Disabling the package restores every modified --rox-* token to its prior value.',
  label_documentProvider: 'Document Provider',
  summary_documentProvider:
    'Editor or viewer for documents of declared file types, opened in the file pane of Chat, Drive and split layout (needs compatibility.requires documentProvider).',
  rule_documentProvider:
    "Edit mode needs the person's edit access and documents.write; otherwise preview. When off or disabled, the document opens in the built-in file view with its original download.",
  fallback_additive:
    'Renders all live contributions in <packageId>/<contributionId> order; throwing contributions isolate and disable after 5 errors in 60s.',
  fallback_exclusive:
    'Service picks one deterministic holder in slotHolders; built-in host view renders while pending, on throw, or after 5 errors in 60s.',
  slot_object_header_badge:
    "Badge beside an object's title in a split pane header.",
  slot_entity_row_badge:
    'Badge at the trailing end of an entity row in a list.',
  slot_pane_header_action:
    'Action control in the right-hand toolbar of a split pane header.',
  slot_pane_inspector_section:
    'Section inside the side-panel inspector of a split pane.',
  slot_chat_message_footer:
    'Row rendered beneath a finished message in conversation views.',
  slot_composer_accessory: 'Accessory control beside the composer action bar.',
  slot_status_bar_item: 'Status item in the application status bar.',
  slot_app_overlay: 'Floating overlay above the application frame.',
  slot_chat_code_block:
    'Exclusive renderer for fenced Markdown code blocks, optionally narrowed by language qualifier.',
  slot_document_preview:
    'Exclusive preview renderer for documents and files (fileOpener semantics), narrowed by normalized extension or type qualifiers such as sqlite, parquet, jsonl, sql, docx, or pdf.',
  slot_task_card: 'Exclusive task card body renderer.',
  slot_chat_message_action:
    'Action button in a message action bar across channel and agent conversations.',
  slot_chat_message_meta:
    'Metadata item beneath a message across channel and agent conversations.',
  slot_tool_result_view:
    'Exclusive renderer for an agent tool call result, narrowed by normalized tool name qualifier.',
  slot_approval_detail:
    'Supplemental detail beneath a pending approval request; host keeps the decision buttons.',
  slot_home_section: 'Section on the workspace Home screen.',
  slot_settings_section: 'Section on the general Settings screen.',
  slot_session_row_status:
    'Status indicator on an agent session row in the sidebar.',
  slot_session_row_action:
    'Trailing action on an agent session row in the sidebar.',
  slot_message_directive:
    'Exclusive renderer for standalone ::name{attr="val"} directive lines in Markdown messages, narrowed by directive name qualifier.',
  slot_diff_renderer: 'Exclusive renderer for unified diffs in DiffView.',
  slot_browser_toolbar_action:
    'Additive action control in the inline preview and browser toolbar.',
  slot_pending_interaction:
    'Exclusive renderer beside a pending approval or interaction, narrowed by interaction kind qualifier; host keeps Approve and Deny controls.',
  slot_sidebar_footer_disclosure:
    'Additive disclosure control in the outer sidebar-next footer.',
  slot_provider_icon:
    'Exclusive icon renderer for an AI provider, narrowed by provider id qualifier.',
  slot_thread_header_row:
    'Additive header strip beneath an agent or channel SplitHeader.',
  slot_composer_send_menu:
    'Additive menu control beside the Send button in agent and channel composers.',
  cap_tasks_read: 'Read visible tasks and task metadata.',
  cap_tasks_write: 'Update task status, assignee, or session links.',
  cap_projects_read: 'Read visible project metadata.',
  cap_sessions_read:
    'Read visible agent sessions, plans, and redacted journals.',
  cap_sessions_write: 'Submit answers or rename editable agent sessions.',
  cap_sessions_start: 'Start, fork, or import agent sessions.',
  cap_sessions_link: 'Link an agent session to a task.',
  cap_sessions_share: 'Grant or revoke non-escalating session shares.',
  cap_messages_write: 'Post messages to authorized discussions.',
  cap_model_call: "Complete bounded prompts with the session's selected model.",
  cap_usage_read: 'Read per-session token and cost aggregates.',
  cap_documents_read: 'Read authorized workspace documents.',
  cap_documents_write: 'Write markdown revisions to editable documents.',
  cap_memory_read: 'Read project-scoped memory entries.',
  cap_memory_write: 'Write project-scoped memory entries.',
  cap_attachments_read:
    'Read authorized attachment metadata and bounded bytes.',
  cap_runtimes_read: 'Read credential-free runtime availability and status.',
  cap_messages_read: 'Read message text and composer query prefixes.',
  cap_files_read:
    'Read files under an authorized path prefix on a paired machine.',
  cap_files_write:
    'Write files under an authorized path prefix on a paired machine.',
  cap_network_connect: 'Make SSRF-guarded HTTPS requests to allowlisted hosts.',
  cap_network_publish: 'Publish a local port lease on a paired machine.',
  cap_process_launch:
    'Launch an allowlisted CLI tool lease on a paired machine.',
  cap_computer_control:
    'Control an interactive desktop session under a verified lease.',
  cap_connections_use:
    'Call allowlisted tools on an enabled remote MCP connection.',
  cap_connections_manage:
    'Inspect, test, toggle, or disconnect connections without reading secrets.',
  cap_secrets_use:
    'Opaque-reference credential injection on allowlisted target hosts; raw secret bytes never leave the host.',
  cap_catalog_propose:
    'Stage verified external catalog drafts into the curator review queue.',
  cap_dictation_transcribe:
    'Submit audio bytes to the trusted dictation transcription route.',
  cap_ui_split: 'Open a host-minted ObjectRef in an adjacent split pane.',
  cap_profile_read: 'Reserved: read extension profile metadata.',
  cap_profile_write: 'Reserved: propose extension profile changes.',
  cap_agents_delegate: 'Reserved: delegate subtasks across specialist agents.',
  cap_journal_read:
    'Reserved: raw unredacted journal access (extensions use sessions.read).',
  contract:
    'Transforms run declaratively in key order; visible and hidden ids must remain a duplicate-free subset of input ids.',
  transform_task_list: 'Workspace and project task list views.',
  transform_conversation_list: 'Agent conversation list in the sidebar.',
  transform_message_list: 'Messages rendered inside a conversation.',
  composer_mention: 'Adds a section to the @ mentions menu.',
  composer_slash: 'Appends commands to the / slash menu after host commands.',
  composer_plus: 'Adds items to the composer + attachment/action menu.',
  composer_banner: 'Renders a status banner above the composer surface.',
  style_chat_surface: 'Conversation container custom properties.',
  style_chat_message: 'Per-message bubble and typography custom properties.',
  style_chat_code_block: 'Fenced code block custom properties.',
  style_theme_preview: 'Theme preview swatch custom properties.',
  sidebar_conversations: 'Agent and chat conversation list.',
  sidebar_agents: 'Owned and teammate agent list.',
  sidebar_tasks: 'Tasks sidebar list.',
  safeMode:
    'Safe mode suspends all web and server extensions for the user without clearing per-package settings. Agents may enter safe mode; only a person can exit via the app banner.',
} as const;
