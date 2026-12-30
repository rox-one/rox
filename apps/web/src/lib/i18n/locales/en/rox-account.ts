export default {
  // Scope switcher & ownership context
  scopeSwitcherLabel: 'Account scope switcher',
  scopePersonal: 'Personal',
  scopeTeam: 'Team',
  scopeSwitcherHint:
    'Changes whose data you see in overview, privacy, storage, contacts, model keys, and model usage',
  scopeActiveContext: 'Active scope: {{scope}}',
  scopeNoTeamHint: 'No team yet',
  scopeCreateTeam: 'Create',
  scopeJoinTeam: 'Join',
  scopeSwitchToPersonal: 'Switch to Personal',
  scopeSwitchToTeam: 'Switch to {{team}}',

  // Shared status & error labels
  statusLoading: 'Loading…',
  statusUnavailable: 'Temporarily unavailable',
  statusDisabled: 'Service disabled',
  statusZero: 'Zero balance',
  statusReady: 'Ready',
  statusError: 'Could not load data',
  referenceCodeLabel: 'Reference code: {{code}}',
  retrySafe: 'Try again safely',
  noDataDash: '—',
  copy: 'Copy',
  copied: 'Copied',
  save: 'Save',
  cancel: 'Cancel',
  back: 'Back',
  close: 'Close',
  remove: 'Remove',
  enabled: 'Enabled',
  disabled: 'Disabled',

  // Overview
  overviewHandleLabel: 'Handle',
  overviewProfileStatusLabel: 'Profile visibility',
  overviewProfilePrivate: 'Private (default)',
  overviewProfilePublic: 'Public',
  overviewPasskeyLabel: 'Passkey protection',
  overviewPasskeyProtected: '{{count}} passkeys active',
  overviewPasskeyMissing: 'Passkey setup required',
  overviewMailboxLabel: 'Rox mailbox',
  overviewMailStatusReserved: 'Reserved',
  overviewMailStatusInboundReady:
    'Receiving works, sending is being configured',
  overviewMailStatusSendReady: 'Sending ready',
  overviewMailStatusSetupRequired: 'Setup required',
  overviewStorageSection: 'Personal drive',
  overviewStoragePilotNote:
    '1 TB limit; actual availability depends on the shared pilot pool.',
  overviewStorageMyFiles: 'My files',
  overviewStorageTeamShare: 'Used by team from my share',
  overviewStorageFree: 'Free',
  overviewModelsSection: 'Model keys & reset',
  overviewModelKeyLabel: 'Model API key',
  overviewModelKeyReadyToClaim: 'Ready to claim',
  overviewModelKeyActive: '{{count}} active keys (secret hidden)',
  overviewModelKeyNotConfigured: 'Not configured yet',
  overviewNextResetLabel: 'Next quota reset',
  overviewActionFinishSetup: 'Finish setup',
  overviewActionClaimFirstKey: 'Claim first key',
  overviewDelayBannerTitle: 'Provisioning is taking longer than usual',
  overviewGuestPreviewEmailHidden: 'Rox email is hidden from guests.',
  overviewGuestPreviewNoSignInEmail:
    'Your external sign-in email is never shown on public pages.',

  // Profile & Privacy
  profileIdentitySection: 'Public profile',
  profilePhotoLabel: 'Profile photo',
  profileDisplayNameLabel: 'Display name',
  profileBioLabel: 'Bio',
  profileBioPlaceholder: 'Tell people what you work on',
  profileLinksLabel: 'Safe links',
  profileLinksHint: 'Only https:// links are allowed.',
  profileLinkInvalid: 'Use a valid https:// URL.',
  profileAddLink: 'Add link',
  profilePrivacySection: 'Visibility & indexing',
  profileVisibilityLabel: 'Public profile',
  profileVisibilityDesc:
    'Private by default. Only you can view a private profile.',
  profileHideWarning:
    'Hiding your profile does not revoke separately granted invitations, access links, or team memberships.',
  profileShowRoxEmailLabel: 'Show everyone my @rox.one address',
  profileShowRoxEmailNotice:
    'People see it on your profile, in the app, in emails and in notifications instead of your sign-in address. When off, it can still be guessed from your @handle.',
  profileAllowIndexingLabel: 'Allow search engine indexing',
  profileAllowIndexingDesc:
    'Defaults to noindex so search engines do not index your page.',
  profileChannelsSection: 'Published channels',
  profileNoPublishedChannels: 'No published channels yet.',
  profileDmSection: 'Direct messages',
  profileDmPolicyLabel: 'Who can message you',
  profileDmEveryone: 'Everyone',
  profileDmRequests: 'Message requests',
  profileDmFriends: 'Friends only',
  profileDmNobody: 'Nobody',
  profileShareSection: 'Profile links',
  profileShortLinkLabel: 'Short link',
  profileFullLinkLabel: 'Full link',
  profileSaved: 'Profile settings saved',

  // Security & Devices
  securityTitle: 'Sign-in & Devices',
  securityDescription:
    'Manage your external sign-in email, passkeys, active sessions, and access recovery.',
  securitySignInSection: 'External sign-in',
  securitySignInEmailLabel: 'External sign-in email',
  securitySignInEmailDesc:
    'Used only to sign in and recover access. Kept strictly separate from your @rox.one mailbox.',
  securityPasskeysSection: 'Passkeys',
  securityAddPasskey: 'Add backup passkey',
  securityAddPasskeyFailed:
    'Could not confirm the new passkey. Check the list before trying again.',
  securityPasskeyLastUsed: 'Last used: {{date}}',
  securityPasskeyNeverUsed: 'Not used yet',
  securityRenamePasskey: 'Rename',
  securityRevokePasskey: 'Revoke',
  securityLastPasskeyGuard:
    'At least one passkey must remain active so you cannot lock yourself out.',
  securitySessionsSection: 'Active sessions',
  securitySessionCurrent: 'Current session',
  securitySessionThisBrowser: 'This browser',
  securitySessionUnknown: 'Unknown device',
  securitySessionPending: 'Unfinished passkey setup',
  securitySessionLastActive: 'Last active: {{date}}',
  securityRevokeSession: 'Revoke session',
  securityRevokeOtherSessions: 'Revoke all other sessions',
  securitySessionsDesc:
    'Includes connected apps, and devices you signed out of less than a month ago. After you revoke a session, it can keep working for up to an hour.',
  securitySessionsUnavailable:
    'Could not load your other devices. Reload the page, or sign out and sign in again.',
  securityRevokeSessionFailed:
    'Could not confirm that the session ended. Check the list and try again.',
  securityRecoveryDesc:
    'Keep a backup passkey on a second device so you can regain access if a device is lost.',
  securityRecoveryReady: 'Backup passkey configured',
  securityRecoveryReadyDesc:
    'If you lose one device, you can still sign in with the other key.',
  securityRecoveryNeedsBackup: 'Add a second passkey for safer recovery',

  // Rox Mail
  mailSectionTitle: 'Rox Mail (@rox.one)',
  mailSectionDesc:
    'Delivery status for your @rox.one mailbox, external inboxes, and default sender.',
  mailAddressLabel: 'Rox address',
  mailInboundLabel: 'Receiving (Inbound)',
  mailOutboundLabel: 'Sending (Outbound)',
  mailModeForwardingOnly: 'Forwarding only',
  mailStatusWorking: 'Working',
  mailStatusConfiguring: 'Configuring',
  mailStatusReserved: 'Reserved',
  mailStatusNeedsSetup: 'Setup required',
  mailExternalInboxesLabel: 'External mailboxes (Gmail / Outlook)',
  mailNoExternalInboxes: 'No external mailboxes connected.',
  mailPrimarySenderLabel: 'Primary sender',
  mailOpenInbox: 'Open Inbox',
  mailReconnectRetry: 'Retry connection',

  // Storage Drive
  storageTitle: 'Drive & Storage',
  storageDescription:
    'Personal storage breakdown, team contribution consent, large files, and trash.',
  storagePersonalSection: 'Personal storage',
  storageGigabytes: 'GB',
  storageTrash: 'Trash',
  storageUploadReserve: 'Upload reservations',
  storageContributionSection: 'Team storage contribution',
  storageContributionLabel: 'Consented cap for team',
  storageContributionDesc:
    'Controls how much of your personal quota can back the team pool. Team admins never see your personal file names.',
  storageContributionPreviewTitle: 'Impact preview',
  storageContributionPreviewSafe:
    'Reducing your share or leaving will keep the team pool within available capacity.',
  storageContributionPreviewDeficit:
    'Reducing your share or leaving would put the team pool into deficit mode by {{deficit}}.',
  storageSaveContribution: 'Update contribution',
  storageSimulateLeave: 'Preview leaving team',
  storageLargeFilesSection: 'Large personal files',
  storageLargeFilesEmpty: 'No large files found.',
  storageTrashSection: 'Trash',
  storageEmptyTrash: 'Empty trash',
  storagePersonalOnlyNotice:
    'Personal files and trash are visible only in Personal scope.',

  // Models -> Inference Keys
  inferenceKeysTitle: 'Models · Keys',
  inferenceKeysDescription:
    'Bearer keys for external OpenAI-compatible clients at https://api.rox.one/v1. Separate from Rox App API keys.',
  inferenceKeysEndpointLabel: 'API Base URL',
  inferenceKeysAuthHeaderNotice:
    'Use Authorization: Bearer <key> with https://api.rox.one/v1. Do not send model keys in x-rox-user-api-key.',
  inferenceKeysListSection: 'Your model keys',
  inferenceKeysCreateNameLabel: 'Key label',
  inferenceKeysCreateNamePlaceholder: 'e.g. Cursor, local CLI',
  inferenceKeysCreateButton: 'Create model key',
  inferenceKeysClaimButton: 'Claim key',
  inferenceKeysClaimedOnceNotice:
    'Shown once in memory only. Never saved to localStorage, URL, or analytics.',
  inferenceKeysHideSecret: 'Dismiss secret',
  inferenceKeysRotateButton: 'Rotate',
  inferenceKeysRevokeButton: 'Revoke',
  inferenceKeysStatusReadyToClaim: 'Ready to claim',
  inferenceKeysStatusActive: 'Active',
  inferenceKeysStatusRevoked: 'Revoked',
  inferenceKeysStatusRotated: 'Rotated',
  inferenceKeysLastUsed: 'Last used: {{date}}',
  inferenceKeysLimit: 'Limit: {{limit}}',
  inferenceKeysExamplesSection: 'Connection examples',
  inferenceKeysTestSection: 'Connection test',
  inferenceKeysTestButton: 'Test connection',
  inferenceKeysTestPaidNotConfigured:
    'Key created, paid access is not configured yet.',
  inferenceKeysTestSuccess: 'Connection succeeded · estimated cost: {{cost}}',
  inferenceKeysTestFailed: 'Connection test failed',
  appApiKeysBadge: 'Rox app access',
  appApiKeysSignpost:
    'These keys don’t work with https://api.rox.one/v1. Use a model key there.',
  appApiKeysOpenModelKeys: 'Open Model Keys',

  // Models -> Inference Usage
  inferenceUsageTitle: 'Models · Usage',
  inferenceUsageDescription:
    'Token spend, errors, and latency for external model keys. Tracked separately from built-in Rox AI Billing.',
  inferenceUsageSeparateBillingNotice: 'Separate from built-in Rox AI Billing.',
  inferenceUsagePeriodLabel: 'Period',
  inferenceUsagePeriod7d: 'Last 7 days',
  inferenceUsagePeriod30d: 'Last 30 days',
  inferenceUsageKeyFilterLabel: 'Filter by key',
  inferenceUsageModelFilterLabel: 'Filter by model',
  inferenceUsageAllKeys: 'All keys (including revoked)',
  inferenceUsageAllModels: 'All models',
  inferenceUsageMetaLine:
    'Currency: {{currency}} · Timezone: {{timezone}} · Updated: {{updated}}',
  inferenceUsageBalanceLabel: 'Remaining balance',
  inferenceUsageCostLabel: 'Total spend',
  inferenceUsageInputTokensLabel: 'Input tokens',
  inferenceUsageCachedTokensLabel: 'Cached tokens',
  inferenceUsageOutputTokensLabel: 'Output tokens',
  inferenceUsageErrorsLabel: 'Errors',
  inferenceUsageMedianLatencyLabel: 'Median latency',
  inferenceUsageP95LatencyLabel: 'p95 latency',
  inferenceUsageStateUnavailable:
    'Usage metrics are temporarily unavailable. This does not mean zero spend.',
  inferenceUsageStateDisabled:
    'Model inference service is disabled or not configured for this scope.',
  inferenceUsageStateZero:
    'No model spend recorded for the selected period and filters.',
  inferenceUsageExportCsv: 'Export CSV',
  inferenceUsageExportJson: 'Export JSON',
  inferenceUsageExportNotice:
    'Exports contain aggregated usage metrics only — never API secrets or prompts.',

  // Team Workspace
  teamWorkspaceTitle: 'Organization · Profile, Members & Shared Drive',
  teamWorkspaceDescription:
    'Manage your active team handle, invite links, join applications, and shared team storage pool.',
  teamWorkspaceNoTeamTitle: 'You are not in a team yet',
  teamWorkspaceNoTeamDesc:
    'Create a team workspace or join an existing one with an invite link.',
  teamWorkspaceCreateNamePlaceholder: 'Team name',
  teamWorkspaceCreateHandlePlaceholder: 'team-handle',
  teamWorkspaceJoinCodePlaceholder: 'https://rox.one/@team/join/code or code',
  teamWorkspaceRoleLabel: 'Your role',
  teamWorkspaceHandleLabel: 'Team @handle',
  teamWorkspaceVisibilityLabel: 'Visibility',
  teamWorkspaceInviteSection: 'Invite link & join applications',
  teamWorkspaceInviteLinkLabel: 'Invite link',
  teamWorkspaceApplicationsLabel: 'Pending join applications',
  teamWorkspaceNoApplications: 'No pending join applications.',
  teamWorkspaceApprove: 'Approve',
  teamWorkspaceReject: 'Reject',
  teamWorkspaceDriveSection: 'Shared team drive',
  teamWorkspaceDriveBase: 'Base team quota (10 GB)',
  teamWorkspaceDriveContributions: 'Total member contributions',
  teamWorkspaceDriveUsed: 'Used by team',
  teamWorkspaceDriveFree: 'Available in team pool',
  teamWorkspaceDeficitBanner:
    'Deficit mode: team storage exceeds available capacity by {{deficit}}. New uploads are restricted until space is freed or contributions increase.',
  teamWorkspacePrivacyGuarantee:
    'Team admins see team resources, storage, and how much AI each member used while on the team. The team owner also sees its cost. Neither sees members’ personal files, personal model keys, or personal notes.',

  // Contacts Directory
  contactsTitle: 'Contacts',
  contactsDescription:
    'Find people by public @handle or name, manage friends and requests, and keep private notes.',
  contactsTabAll: 'All',
  contactsTabFriends: 'Friends',
  contactsTabRequests: 'Requests',
  contactsTabFollowing: 'Following',
  contactsTabBlocked: 'Blocked',
  contactsSearchPlaceholder: 'Search @handle, name, or your contacts…',
  contactsEmpty: 'No contacts match this view.',
  contactsPrivateNotesLabel: 'Private note (visible only to you)',
  contactsPrivateNotesPlaceholder: 'Add a personal note…',
  contactsTagsLabel: 'Personal labels',
  contactsAddTagPlaceholder: 'Add label',
  contactsFavorite: 'Favorite',
  contactsUnfavorite: 'Remove favorite',
  contactsAddFriend: 'Add friend',
  contactsAcceptFriend: 'Accept request',
  contactsRemoveFriend: 'Remove friend',
  contactsMessage: 'Message',
  contactsReport: 'Report',
  contactsBlock: 'Block',
  contactsUnblock: 'Unblock',
  contactsReportedToast: 'Report submitted for {{handle}}',
  contactsExternalEmailHidden:
    'External sign-in emails are never shown in Contacts.',

  publicPageOpen: 'Open',
  publicPageTitle: 'Public page',
  publicPageReload: 'Reload the page',
  publicPageCopy: 'Copy the page link',
  publicPageLoading: 'Loading the public page',
  publicPageFailed: "The page didn't load",
  publicPageFailedText: 'Check your connection and try again.',
  publicPageClosed: 'Nothing is published here yet',
  publicPageClosedText:
    'Turn on Public profile in the account settings and save. Until then other people see “not found” at this address.',
  personalDetailsInTeam:
    'Your name, picture and sign-in email stay your own in a team workspace.',
  profileIdentityDescription: 'What people see at your public link.',
  draftUnsaved: 'You have unsaved profile changes',
  draftCancel: 'Discard',
  draftSaveFailed:
    "Couldn't save the profile. Your changes are still here, try again.",
  securityPasskeyCount: 'Passkeys: {{count}}',
  securitySessionCount: 'Signed-in devices: {{count}}',
  heroDiskLabel: 'Drive',
  storageUsedOf: '{{used}} of {{total}}',
  storageOfTotal: 'of {{total}}',
  storageMeterLabel: 'Storage used',
};
