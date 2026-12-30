import { t } from '@app/lib/i18n';
import { OptionSelect } from '@ui';
import type { JSX } from 'solid-js';

export function InspectorSelect<T extends string>(props: {
  label: string;
  value: T | undefined;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  renderIcon?: (value: T) => JSX.Element;
}) {
  return (
    <OptionSelect
      label={props.label}
      size="sm"
      options={props.options}
      value={props.value}
      onChange={props.onChange}
      placeholder={t('canvasEditor.mixed')}
      icon={props.renderIcon}
    />
  );
}
