import Asana from '@assets/icons/logo-asana.svg';
import ClickUp from '@assets/icons/logo-clickup.svg';
import Jira from '@assets/icons/logo-jira.svg';
import Linear from '@assets/icons/logo-linear.svg';
import Notion from '@assets/icons/logo-notion.svg';
import Slack from '@assets/icons/logo-slack.svg';
import Superhuman from '@assets/icons/logo-superhuman.svg';
import Airtable from '@assets/icons/replacements/airtable.svg';
import Dropbox from '@assets/icons/replacements/dropbox.svg';
import Salesforce from '@assets/icons/replacements/salesforce.svg';
import Calendly from '@icon/onboarding-calendly.svg';
import HubSpot from '@icon/onboarding-hubspot.svg';
import Zoom from '@icon/onboarding-zoom.svg';
import { Show } from 'solid-js';
import { Dynamic } from 'solid-js/web';

const LOGOS = {
  airtable: Airtable,
  asana: Asana,
  calendly: Calendly,
  clickup: ClickUp,
  dropbox: Dropbox,
  hubspot: HubSpot,
  jira: Jira,
  linear: Linear,
  notion: Notion,
  salesforce: Salesforce,
  slack: Slack,
  superhuman: Superhuman,
  zoom: Zoom,
};

/** The sign of a program from the comparison, its first letter without one.
    Decorative: the name stands beside it. */
export function AppLogo(props: { id: string; name: string }) {
  const logo = () => LOGOS[props.id as keyof typeof LOGOS];
  return (
    <span class="rx-app-logo" aria-hidden="true">
      <Show when={logo()} fallback={props.name[0]}>
        {(component) => (
          <Dynamic component={component()} width="22" height="22" />
        )}
      </Show>
    </span>
  );
}
