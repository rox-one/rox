// Text shared by every email provider's connect and inbox status surfaces.
export default {
  chooseProvider: 'Choose the provider for the inbox you want to connect.',
  googleOrMicrosoftDescription:
    'Connect Gmail, Outlook.com, or an individual Microsoft 365 account.',
  googleDescription: 'Connect a Gmail or Google Workspace account.',
  providerPermissions:
    "Gmail and Outlook connect email and calendar together. Keep the email permissions checked on the provider's screen.",
  loadingProviders: 'Loading email providers…',
  loadProvidersFailed: 'Could not load email providers. Try again.',
  gmail: 'Gmail',
  outlook: 'Outlook / Microsoft 365',
  yandex: 'Yandex Mail',
  yandexConnect: 'Connect Yandex Mail',
  yandexDescription: 'Connect your mailbox by signing in to Yandex.',
  yandexProviderPermissions:
    'Yandex Mail connects mail only. Gmail and Outlook can also connect calendar. Keep the requested mail permissions on the provider’s screen.',
  yandexUnavailable: 'Yandex Mail is not available to connect right now.',
  yandexPending: 'Yandex sign-in returned, but your mailbox is not connected yet.',
  yandexFinishing: 'Finishing your Yandex Mail connection…',
  yandexNotCompleted: 'The Yandex Mail connection did not finish. Please try again.',
  yandexIdentityConflict: 'This mailbox is linked through a different account.',
  otherProviderWithoutYandex: 'Mail.ru and other IMAP accounts',
  otherProvider: 'Other',
  otherProviderExamples: 'Yandex Mail, Mail.ru',
  connectSuggestedAddress: 'Connect {{email}}',
  connectYourEmail: 'Connect your email',
  suggestedInboxDescription:
    'Read and reply to messages from this inbox in Rox.',
  connectInboxDescription:
    'Bring your inbox into Rox to triage signal from noise, reply faster, and let agents work alongside your mail.',
  differentAccount: 'Use a different account',
  syncingInbox: 'Syncing your inbox',
  syncingInboxDescription:
    'Your existing mail will appear here as it syncs. You can keep using Rox while it finishes.',
  connectEmail: 'Connect email',
  noEmailAccountConnected: 'No email account connected.',
  connectCalendar: 'Connect calendar',
  retry: 'Try again',
  credentialsUnreadableTitle: 'Reconnect your inbox',
  credentialsUnreadableDetails:
    "Rox can't read this mailbox's saved password. Reconnect to continue.",
  mailboxIssueTitle: 'Mailbox sync needs attention',
  mailboxIssueDetails:
    'Rox keeps retrying. If this continues, reconnect the inbox.',
  credentialsUnreadableAskOwner:
    "Rox can't read this mailbox's saved password. Ask the inbox owner to reconnect.",
  mailboxIssueAskOwner:
    'Rox keeps retrying. If this continues, ask the inbox owner to reconnect.',
  reconnect: 'Reconnect',
  beta: 'Beta',
  comingSoon: 'Soon',
};
