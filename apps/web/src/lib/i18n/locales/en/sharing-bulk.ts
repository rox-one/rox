export default {
  // What will be left out or limited, shown before sharing.
  leftOut: {
    one: '{{names}} will be left out, because only its owner can share it.',
    other:
      '{{names}} will be left out, because only their owners can share them.',
  },
  notOwner: {
    one: "You don't own {{names}}, so recipients get view access through the message. Only its owner can grant more.",
    other:
      "You don't own {{names}}, so recipients get view access through the message. Only their owners can grant more.",
  },
  split:
    'Each recipient gets {{messages}} messages, because a message holds up to {{limit}} items. Your message goes in the first.',
  // What a finished share did.
  notAll: 'Not every recipient got every item.',
  accessNotUpdated:
    'Every recipient got every item, but some access was not updated.',
  retryHint: '{{summary}} Retry repeats only what failed.',
  problemFailed: 'access was not updated',
  problemNotAllowed: 'only the owner can change access',
  problemUnsupported: 'access cannot be changed here',
  didNotGet: '{{name}} did not get {{names}}.',
  gotBut: '{{name}} got {{names}}, but {{problem}}.',
  moreItems: '{{count}} more',
  // Who has the selected items.
  levelMixed: 'Mixed access',
  linkMixed: 'Anyone or team members with the link',
  currentAccess: 'Current access',
  peopleWithAccess: 'People with access',
  nobodyElse: 'No one else has been added to these items.',
  generalAccess: 'General access',
  linkSharing: 'Link sharing',
  linkOff: 'Turn off link sharing',
  linkOffLabel: 'Confirm turning off link sharing',
  linkKeep: 'Keep link sharing',
  linkOffQuestion: {
    one: 'Turn off link sharing on {{count}} item?',
    other: 'Turn off link sharing on {{count}} items?',
  },
  linkOffSweeps:
    "Turning off a document's link also removes everyone added to it directly when it runs.",
  linkOffSweepsKnown:
    "Turning off a document's link also removes everyone added to it directly: {{people}} on {{items}}, and anyone added before it runs.",
  teamOff: 'Turn off team access',
  restrict: 'Restrict access',
  restrictState:
    "Remove everyone above and turn off link and team sharing. Access through a folder you didn't select stays.",
  restrictLabel: 'Confirm restricting access',
  restrictKeep: 'Keep access',
  restrictConfirm: {
    one: 'Restrict {{count}} item',
    other: 'Restrict {{count}} items',
  },
  restrictQuestion: {
    one: "Restrict access to {{count}} item? Everyone listed above loses access, and link and team sharing turn off. Access through a folder you didn't select stays.",
    other:
      "Restrict access to {{count}} items? Everyone listed above loses access, and link and team sharing turn off. Access through a folder you didn't select stays.",
  },
  restrictSweeps:
    'On a document with link sharing, anyone added directly before it runs loses access too.',
  restrictUnnamed: {
    one: "This includes a conversation whose name couldn't be loaded.",
    other:
      "This includes {{count}} conversations whose name couldn't be loaded.",
  },
  loadingName: 'Loading name',
  itemCount: { one: '{{count}} item', other: '{{count}} items' },
  peopleCount: { one: '{{count}} person', other: '{{count}} people' },
  allItems: { other: 'All {{count}} items' },
  someItems: '{{count}} of {{total}} items',
  removeFrom: {
    one: 'Remove {{name}} from {{count}} item',
    other: 'Remove {{name}} from {{count}} items',
  },
  recipient: 'recipient',
  remove: 'Remove',
  locked:
    "You can't change sharing on {{count}} of {{total}} items ({{names}}). Only an item's owner can.",
  loadFailed: {
    one: "Couldn't load who has {{names}}, so it is left out.",
    other: "Couldn't load who has {{names}}, so they are left out.",
  },
  folderCascade:
    'Taking access away from a folder also takes away the access it gave to everything in the folder.',
  changing: 'Changing access…',
  retryLabel: 'Confirm trying again',
  retryKeep: "Don't try again",
  retryQuestion: {
    one: "Try again? Turning off a document's link now also removes {{count}} person added to it since the first try, and anyone added before it runs.",
    other:
      "Try again? Turning off a document's link now also removes {{count}} people added to it since the first try, and anyone added before it runs.",
  },
  loadingAccess: 'Loading who has access',
  off: 'Off',
  offAll: 'Off on all {{count}} items',
  on: 'On · {{coverage}}',
  coverageAll: { other: 'all {{count}} items' },
  // How a change of access went.
  removed: {
    one: 'Removed {{name}} from {{count}} item.',
    other: 'Removed {{name}} from {{count}} items.',
  },
  linkTurnedOff: {
    one: 'Turned off link sharing on {{count}} item.',
    other: 'Turned off link sharing on {{count}} items.',
  },
  linkTurnedOffPeople:
    'Turned off link sharing on {{items}} and removed {{people}} added directly.',
  teamTurnedOff: {
    one: 'Turned off team access on {{count}} item.',
    other: 'Turned off team access on {{count}} items.',
  },
  restricted: {
    one: 'Restricted access to {{count}} item.',
    other: 'Restricted access to {{count}} items.',
  },
  unfinished:
    "Couldn't finish changing {{count}} of {{total}} items: {{names}}.",
  ownersOnly: 'Only their owner can change who has them.',
  addedSince: {
    one: 'People were added to {{names}} since, so it was left as is.',
    other: 'People were added to {{names}} since, so they were left as is.',
  },
  // The share form.
  shareTitle: { one: 'Share {{count}} item', other: 'Share {{count}} items' },
  sharedWith: 'Shared with {{name}}',
  sharedWithCount: {
    one: 'Shared with {{count}} recipient',
    other: 'Shared with {{count}} recipients',
  },
  done: 'Done',
  permission: 'Permission',
  unknownPerson: 'Unknown person',
  optionalMessage: 'Optional message',
  recipientPlaceholder: 'To: Email or group',
  sendAsGroup: 'Send As Group Message',
  asGroupOn: 'Creates a new group message with all recipients',
  asGroupOff: 'Send a message to each recipient',
  access: 'Access:',
  channelAccessFailed: 'Failed to set channel permissions',
  messageFailed: 'Message failed to send',
  someFailed: 'Some messages failed to send',
  messagesSent: 'Messages sent',
  messageSent: 'Message sent',
  formLoadFailed: 'This form’s sharing couldn’t be loaded.',
  // Sharing into the app from the phone.
  send: 'Send',
  composerFailed: "Couldn't load the composer.",
  composerFailedHint: 'Close the sheet and try sharing again.',
  sendFailed: 'Failed to send message',
  selectRecipient: 'Select a recipient',
  selectValidRecipient: 'Select a valid recipient',
  addMessage: 'Add a message',
  uploadFailed: {
    one: "{{count}} attachment couldn't upload.",
    other: "{{count}} attachments couldn't upload.",
  },
  retrying: 'Retrying…',
  recipients: 'Recipients',
  sheetPlaceholder: 'To: People, channels, or email addresses',
  shareToRox: 'Share to Rox',
  discardTitle: 'Discard this share?',
  discardBody: 'Your message and shared attachments will be removed.',
  keepEditing: 'Keep editing',
  discard: 'Discard',
  iosUnsupported: "Can't share {{name}} from iOS yet",
  clearFailed: 'Unable to clear this share. Please try again.',
  channelSections: 'Channel sections',
};
