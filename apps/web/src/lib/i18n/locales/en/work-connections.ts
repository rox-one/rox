export default {
  title: 'Agents and code',
  description:
    'Connect where you already work. Sessions, merge requests and tasks from there appear on Home.',
  agents: 'Your agents',
  codeHosts: 'Where your code lives',
  steps: 'Connection steps',

  otherAgents: 'Another agent',
  purposeClaudeCode:
    'Sessions from your computer: what runs, what waits for you.',
  purposeCodex: 'Sessions in the OpenAI cloud or on your computer.',
  purposeCursor: 'Cursor Cloud sessions, started and followed from Rox.',
  purposeOtherAgents:
    'Gemini CLI, OpenCode, Windsurf, or any agent that speaks ACP.',
  purposeGithub: 'Pull requests, reviews, checks and issues.',
  purposeGitlab: 'Merge requests, reviews, pipelines and issues.',

  connect: 'Connect',
  connecting: 'Connecting…',
  disconnect: 'Disconnect',
  fix: 'Fix',
  open: 'Open',

  statusConnected: 'Connected',
  statusNotConnected: 'Not connected',
  statusOffline: 'Computer is offline',
  statusComputerLinked: 'Computer linked',
  statusChooseRepositories: 'Choose repositories',
  statusSignInAgain: 'Sign in again',
  statusTokenRefused: 'Needs a new token',
  statusUnknown: 'No answer yet',
  loadFailed: 'Couldn’t load the connection. Refresh the page.',
  computers: {
    one: '{{count}} computer',
    other: '{{count}} computers',
  },
  repositories: {
    one: '{{count}} repository is open to Rox.',
    other: '{{count}} repositories are open to Rox.',
  },

  stepComputer: 'Link your computer',
  stepComputerHelp:
    'The RoxD program on your computer passes sessions to Rox. Your keys and files stay with you.',
  stepComputerDone: {
    one: '{{count}} computer is linked.',
    other: '{{count}} computers are linked.',
  },
  linkComputer: 'Link computer',
  linkAnother: 'Link another',
  manageComputers: 'Your computers',
  stepSession: 'Bring a session into Rox',
  stepSessionHelp:
    'Open {{agent}} on that computer and type the command. The session appears in Rox and stays up to date.',
  stepSessionOther:
    'Open the agent on that computer and type the command. It works in Gemini CLI, OpenCode, Windsurf, Cursor and Antigravity. Other ACP agents are chosen in RoxD itself.',
  codexCloud: 'In the OpenAI cloud',
  codexComputer: 'On your computer',

  githubStepAccount: 'Sign in to GitHub',
  githubStepAccountHelp:
    'GitHub asks you to confirm, then brings you back to Rox.',
  githubExpired: 'GitHub ended the sign-in. Sign in again to see your work.',
  githubSignIn: 'Sign in with GitHub',
  githubLinked: 'Connected as {{account}}.',
  githubStepRepositories: 'Choose repositories',
  githubStepRepositoriesHelp:
    'Rox sees only the repositories you choose on GitHub.',
  githubChoose: 'Choose on GitHub',
  githubManage: 'GitHub settings in Rox',

  gitlabStepToken: 'Create a token in GitLab',
  gitlabStepTokenHelp:
    'The name and the one permission, read_api, are already filled in. Press the create button there and copy the token.',
  gitlabHost: 'GitLab address',
  gitlabHostInvalid: 'Enter an address such as gitlab.com.',
  gitlabOpen: 'Open GitLab',
  gitlabStepPaste: 'Paste the token here',
  gitlabToken: 'Access token',
  gitlabTokenHelp:
    'With it Rox can only read. The token is stored encrypted and never shown again.',
  gitlabConnect: 'Connect GitLab',
  gitlabConnected: 'GitLab connected',
  gitlabReplace: 'Replace token',
  gitlabExpires: 'The token works until {{date}}.',
  gitlabRefused:
    'GitLab no longer takes this token. Create a new one and replace it.',
  gitlabDisconnectTitle: 'Disconnect GitLab?',
  gitlabDisconnectBody:
    'Rox deletes its copy of the token. In GitLab the token keeps working until you revoke it there.',
  gitlabDisconnectFailed: 'Couldn’t disconnect GitLab',
  gitlabErrorHost:
    'Rox can’t reach this address. It needs a GitLab that is open to the internet over https.',
  gitlabErrorNotGitlab: 'There is no GitLab at this address.',
  gitlabErrorToken:
    'GitLab didn’t take the token. Check that it was copied whole and has not expired.',
  gitlabErrorScope:
    'This token can’t read projects. Create one with the read_api permission.',
  gitlabErrorOther: 'Couldn’t connect GitLab. Try again in a minute.',
};
