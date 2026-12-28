import { formatLocale, t } from '@app/lib/i18n';
import { ColorPickerPopover } from '@theme/components/ColorPickerPopover';
import { fromLch, toHex } from '@theme/mercury/color-math';
import {
  DEFAULT_MERCURY_SETTINGS,
  isDefaultMercury,
  MERCURY_COLORS,
  MERCURY_RADIUS_RANGE,
} from '@theme/mercury/settings';
import { mercurySettings } from '@theme/signals/mercurySignals';
import type { ThemeDensity } from '@theme/types/themeTypes';
import { getOklch, type OklchColor } from '@theme/utils/colorUtil';
import { updateMercurySettings } from '@theme/utils/themeUtils';
import { cn, RadioGroup, Slider, Tabs, Tooltip } from '@ui';
import { createMemo, createSignal, For, Show } from 'solid-js';
import {
  SettingsButton,
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from '../primitives';

/** Every hue, on the swatch that opens the picker. */
const ALL_HUES =
  'conic-gradient(oklch(0.7 0.17 0), oklch(0.75 0.15 60), oklch(0.8 0.15 110), oklch(0.75 0.15 160), oklch(0.72 0.13 220), oklch(0.65 0.18 280), oklch(0.68 0.2 330), oklch(0.7 0.17 360))';

const formatPercent = (value: number) =>
  new Intl.NumberFormat(formatLocale(), { style: 'percent' }).format(
    value / 100
  );

const formatPixels = (value: number) =>
  t('mercuryTheme.pixels', {
    value: new Intl.NumberFormat(formatLocale()).format(value),
  });

/** A round color sample, with a ring around the one in use. */
function Swatch(props: { background: string; isPicked: boolean }) {
  return (
    <span
      class={cn(
        'size-5 rounded-full ring-1 ring-inset ring-ink/15 outline-offset-2 outline-ink-muted touch:size-6',
        props.isPicked && 'outline-2'
      )}
      style={{ background: props.background }}
    />
  );
}

/** Any color outside the presets. */
function CustomColor(props: { color: string; isPicked: boolean }) {
  // Kept apart from the setting while the picker is open: a gray written as
  // `#rrggbb` forgets its hue.
  const [picked, setPicked] = createSignal<OklchColor>(getOklch(props.color));
  const pick = (channel: Partial<OklchColor>) => {
    const next = { ...picked(), ...channel };
    setPicked(next);
    updateMercurySettings({ color: toHex(fromLch(next)) });
  };
  const label = () =>
    props.isPicked
      ? t('mercuryTheme.customColorInUse', { color: props.color })
      : t('mercuryTheme.customColor');

  return (
    <ColorPickerPopover
      l={() => picked().l}
      c={() => picked().c}
      h={() => picked().h}
      onL={(l) => pick({ l })}
      onC={(c) => pick({ c })}
      onH={(h) => pick({ h })}
      onOpenChange={(isOpen) => {
        if (isOpen) setPicked(getOklch(props.color));
      }}
      ariaLabel={label()}
      class="w-80"
      triggerClass="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
      trigger={
        <Tooltip
          as="span"
          label={label()}
          class="flex size-7 items-center justify-center touch:size-11"
        >
          <Swatch
            background={props.isPicked ? props.color : ALL_HUES}
            isPicked={props.isPicked}
          />
        </Tooltip>
      }
    />
  );
}

function ColorRow(props: { ref: (swatches: HTMLDivElement) => void }) {
  const color = () => mercurySettings().color;
  const presets = createMemo(() => [
    { color: MERCURY_COLORS.blue, name: t('mercuryTheme.blue') },
    { color: MERCURY_COLORS.purple, name: t('mercuryTheme.purple') },
    { color: MERCURY_COLORS.pink, name: t('mercuryTheme.pink') },
    { color: MERCURY_COLORS.orange, name: t('mercuryTheme.orange') },
    { color: MERCURY_COLORS.green, name: t('mercuryTheme.green') },
    { color: MERCURY_COLORS.graphite, name: t('mercuryTheme.graphite') },
  ]);

  return (
    <SettingsRow
      stackOnNarrow
      label={t('mercuryTheme.color')}
      target="Mercury color"
      description={t('mercuryTheme.colorDescription')}
    >
      <div
        ref={props.ref}
        class="flex min-w-0 items-center gap-0.5 touch:-ml-2.5 touch:gap-0"
      >
        <RadioGroup
          aria-label={t('mercuryTheme.color')}
          value={color()}
          onChange={(next) => updateMercurySettings({ color: next })}
          class="flex-row gap-0.5 touch:gap-0"
        >
          <For each={presets()}>
            {(preset) => (
              <Tooltip as="span" label={preset.name}>
                <RadioGroup.Item value={preset.color}>
                  <RadioGroup.ItemControl class="size-7 border-0 data-checked:bg-transparent touch:size-11">
                    <Swatch
                      background={preset.color}
                      isPicked={color() === preset.color}
                    />
                  </RadioGroup.ItemControl>
                  <RadioGroup.ItemLabel class="sr-only">
                    {preset.name}
                  </RadioGroup.ItemLabel>
                </RadioGroup.Item>
              </Tooltip>
            )}
          </For>
        </RadioGroup>
        <CustomColor
          color={color()}
          isPicked={!presets().some((preset) => preset.color === color())}
        />
      </div>
    </SettingsRow>
  );
}

function SliderRow(props: {
  label: string;
  target: string;
  description?: string;
  value: number;
  /** Writes the value with its unit. */
  format: (value: number) => string;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const reading = () => props.format(props.value);
  return (
    <SettingsRow
      stackOnNarrow
      label={props.label}
      target={props.target}
      description={props.description}
    >
      <Slider
        aria-label={props.label}
        class="w-full @[460px]:w-48"
        value={[props.value]}
        minValue={props.min ?? 0}
        maxValue={props.max ?? 100}
        step={props.step ?? 1}
        onChange={([value]) => props.onChange(value)}
      >
        <Slider.Track>
          <Slider.Fill />
          <Slider.Thumb aria-label={props.label} aria-valuetext={reading()}>
            <Slider.Input aria-label={props.label} />
          </Slider.Thumb>
        </Slider.Track>
      </Slider>
      <span class="w-12 shrink-0 text-right text-sm tabular-nums text-ink-muted">
        {reading()}
      </span>
    </SettingsRow>
  );
}

/** How the Mercury theme looks: one setting for its light and dark theme. The
 *  app around the page is the preview. */
export function MercuryThemeSettings() {
  let swatches: HTMLDivElement | undefined;
  const densities = createMemo<{ value: ThemeDensity; label: string }[]>(() => [
    { value: 'compact', label: t('mercuryTheme.compact') },
    { value: 'loose', label: t('mercuryTheme.loose') },
  ]);
  // Its button leaves with the last change, so focus moves to the first setting.
  const reset = () => {
    updateMercurySettings(DEFAULT_MERCURY_SETTINGS);
    swatches?.querySelector<HTMLInputElement>('input:checked')?.focus();
  };

  return (
    <SettingsSection
      title={t('mercuryTheme.title')}
      target="Mercury"
      description={t('mercuryTheme.description')}
      actions={
        <Show when={!isDefaultMercury(mercurySettings())}>
          <SettingsButton size="sm" onClick={reset}>
            {t('mercuryTheme.reset')}
          </SettingsButton>
        </Show>
      }
    >
      <SettingsCard class="@container">
        <ColorRow
          ref={(element) => {
            swatches = element;
          }}
        />
        <SliderRow
          label={t('mercuryTheme.strength')}
          target="Mercury color strength"
          description={t('mercuryTheme.strengthDescription')}
          value={mercurySettings().strength}
          format={formatPercent}
          step={5}
          onChange={(strength) => updateMercurySettings({ strength })}
        />
        <SliderRow
          label={t('mercuryTheme.transparency')}
          target="Mercury transparency"
          description={t('mercuryTheme.transparencyDescription')}
          value={mercurySettings().transparency}
          format={formatPercent}
          step={5}
          onChange={(transparency) => updateMercurySettings({ transparency })}
        />
        <SliderRow
          label={t('mercuryTheme.radius')}
          target="Mercury rounding"
          value={mercurySettings().radius}
          format={formatPixels}
          min={MERCURY_RADIUS_RANGE.min}
          max={MERCURY_RADIUS_RANGE.max}
          onChange={(radius) => updateMercurySettings({ radius })}
        />
        <SettingsRow
          label={t('mercuryTheme.density')}
          target="Mercury density"
          stackOnNarrow
        >
          <Tabs
            aria-label={t('mercuryTheme.density')}
            size="sm"
            touch="segmented"
            options={densities()}
            value={mercurySettings().density}
            onChange={(density) => updateMercurySettings({ density })}
          />
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}
