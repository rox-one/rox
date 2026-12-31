import availability from '../../../../seo/availability.json';

/**
 * What people can already get, from `seo/availability.json`, the one switch for
 * it. The site never sends anyone to something that does not work yet: a closed
 * item is marked as coming soon, and its buttons open the web app.
 */
export const OPEN: {
  /** Installer paths of `download-redirects.json` whose file is published. */
  installers: readonly string[];
  /** Store apps published as Rox: `ios`, `android`. */
  phoneApps: readonly string[];
  /** Agents write code: they push to GitHub, and Cursor's run from Rox. */
  codeAgents: boolean;
  /** The public MCP server answers at its address. */
  mcp: boolean;
  /** RoxD has a release to install. */
  roxd: boolean;
  /** security.rox.one is up. */
  trustCenter: boolean;
  /** The company has approved the texts of `LEGAL_PAGES`. */
  legal: boolean;
  /** Outlook and Microsoft 365 mail and calendars connect in the app. */
  outlook: boolean;
  /** The app's integrations list offers Notion, Linear and Slack. */
  imports: boolean;
  /** The hosted app has a real GitHub App to connect. */
  github: boolean;
  /** The hosted app takes payments, so a paid plan can be chosen. */
  billing: boolean;
  /** A person's own @rox.one address receives and sends outside mail. */
  roxMail: boolean;
  /** Calls get a live transcript, and a summary of what was said after. */
  callNotes: boolean;
  /** The words of a call, with names and times, stay on its page afterwards. */
  callTranscript: boolean;
  /** Invitations and news reach people without an account by mail. */
  outsideMail: boolean;
  /** Every account gets 10,000 routine runs a month, on the Free plan too. */
  routineRuns: boolean;
} = availability;

/** Pages that bind the company. They stay out of the build until approved. */
export const LEGAL_PAGES: readonly string[] = [
  '/legal',
  '/terms',
  '/privacy',
  '/delete-account',
  '/dpa',
  '/partners',
  '/partners/terms',
];
