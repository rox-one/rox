import {
  RecipientSelector,
  type RecipientSelectorProps,
} from '@core/component/RecipientSelector';
import { cn } from '@ui';
import { withShownAddresses } from './shown-recipients';

/** Email recipient chips and address completion, independent of a compose session. */
export function ComposeRecipientInput(
  props: RecipientSelectorProps<'user' | 'contact' | 'custom'>
) {
  return (
    <RecipientSelector
      {...props}
      setSelectedOptions={(recipients) =>
        props.setSelectedOptions(withShownAddresses(recipients))
      }
      hideBorder
      noPadding
      openOnFocus={props.openOnFocus ?? false}
      hideMenuOnEscape
      showChipAddresses
      markAlreadyAdded
      class={cn('bg-transparent [&_input]:ml-0!', props.class)}
    />
  );
}
