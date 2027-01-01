/** A bot's computer, where its words differ from those of its browser. */
export default {
  title: 'Computer of {{name}}',
  screen: 'Live screen of the computer of {{name}}',
  open: 'Open computer',
  rowOpen: '{{name}} is using its computer',
  rowHeld: 'You have control of the computer',
  loading: 'Loading the computer',
  loadFailed: "Couldn't load the bot's computer.",
  closed: 'The computer is off.',
  closedHint: 'It turns on when the bot next needs it.',
  turnsOff:
    'Turns off by {{time}} at the latest, and everything on it is erased. It has no internet.',
  limits:
    "The bot waits, but programs it started go on and can record what you type. Don't type passwords here.",
  lost: 'You no longer have control of the computer.',
  takeDescription:
    '{{name}} has control of its computer right now. Take control to click and type on it. The bot waits until you hand it back.',
  leaveQuestion: 'Hand the computer back?',
  leaveDescription: "The bot can't carry on until you hand the computer back.",
  turnOff: 'Turn off',
  turnOffQuestion: "Turn off the bot's computer?",
  turnOffDescription:
    'What {{name}} is doing on it stops, and everything on it is erased.',
  keepOn: 'Keep it on',
  problem_close: "Couldn't turn the computer off. Try again.",
  problem_handBack: "Couldn't hand the computer back. Try again.",
};
