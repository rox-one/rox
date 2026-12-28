import { RoxAppIcon } from './RoxAppIcon';

/** The animated app icon and the name, linking home. */
export function SiteLogo() {
  return (
    <a class="rx-logo" href="/" aria-label="Rox, главная">
      <RoxAppIcon size={26} />
      Rox
    </a>
  );
}
