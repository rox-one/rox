import { t } from '@app/lib/i18n';
import { isTouchDevice } from '@core/mobile/isTouchDevice';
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
import { cn, Slider, Tabs, Tooltip } from '@ui';
import { createMemo, createSignal, createUniqueId, For, Show } from 'solid-js';
import {
  SettingsButton,
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from '../primitives';

/** Every hue, on the swatch that opens the picker. */
const ALL_HUES =
  'conic-gradient(oklch(0.7 0.17 0), oklch(0.75 0.15 60), oklch(0.8 0.15 110), oklch(0.75 0.15 160), oklch(0.72 0.13 220), oklch(0.65 0.18 280), oklch(0.68 0.2 330), oklch(0.7 0.17 360))';

/** A round color sample, with a ring around the one in use. */
function Swatch(props: {
  color: string;
  background?: string;
  isPicked: boolean;
}) {
  return (
    <span
      class={cn(
        'size-5 rounded-full ring-1 ring-inset ring-ink/15 outline-offset-2 outline-(--swatch-color) touch:size-6',
        props.isPicked && 'outline-2'
      )}
      style={{
        '--swatch-color': props.color,
        background: props.background ?? props.color,
      }}
    />
  );
}

/** Any color outside the presets. */
function CustomColor(props: { color: string; isPicked: boolean }) {
  // Kept apart from the setting while the picker is open: a gray written as
  // `#rrggbb` forgets its hue, and the setting follows a frame later.
  const [picked, setPicked] = createSignal<OklchColor>(getOklch(props.color));
  const pick = (channel: Partial<OklchColor>) => {
    const next = { ...picked(), ...channel };
    setPicked(next);
    updateMercurySettings({ color: toHex(fromLch(next)) });
  };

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
      ariaLabel={t('mercuryTheme.customColor')}
      class="w-80"
      triggerClass="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-accent"
      trigger={
        <Tooltip
          as="span"
          label={t('mercuryTheme.customColor')}
          class="flex size-7 items-center justify-center touch:size-11"
        >
          <Swatch
            color={props.color}
            background={props.isPicked ? undefined : ALL_HUES}
            isPicked={props.isPicked}
          />
        </Tooltip>
      }
    />
  );
}

function ColorRow() {
  const name = createUniqueId();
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
      description={t('mercuryTheme.colorDescription')}
    >
      <fieldset
        class="flex min-w-0 items-center gap-0.5 touch:-ml-2.5 touch:gap-0"
        aria-label={t('mercuryTheme.color')}
      >
        <For each={presets()}>
          {(preset) => (
            <Tooltip as="span" label={preset.name}>
              <label class="flex size-7 items-center justify-center rounded-full has-focus-visible:ring-2 has-focus-visible:ring-accent touch:size-11">
                <input
                  type="radio"
                  name={name}
                  aria-label={preset.name}
                  checked={color() === preset.color}
                  onChange={() =>
                    updateMercurySettings({ color: preset.color })
                  }
                  class="sr-only"
                />
                <Swatch
                  color={preset.color}
                  isPicked={color() === preset.color}
                />
              </label>
            </Tooltip>
          )}
        </For>
        <CustomColor
          color={color()}
          isPicked={!presets().some((preset) => preset.color === color())}
        />
      </fieldset>
    </SettingsRow>
  );
}

function SliderRow(props: {
  label: string;
  description?: string;
  value: number;
  unit: '%' | ' px';
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const reading = () => `${props.value}${props.unit}`;
  return (
    <SettingsRow
      stackOnNarrow
      label={props.label}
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
  const densities = createMemo<{ value: ThemeDensity; label: string }[]>(() => [
    { value: 'compact', label: t('mercuryTheme.compact') },
    { value: 'loose', label: t('mercuryTheme.loose') },
  ]);

  return (
    <SettingsSection
      title={t('mercuryTheme.title')}
      target="Mercury"
      description={t('mercuryTheme.description')}
      actions={
        <Show when={!isDefaultMercury(mercurySettings())}>
          <SettingsButton
            size="sm"
            onClick={() => updateMercurySettings(DEFAULT_MERCURY_SETTINGS)}
          >
            {t('mercuryTheme.reset')}
          </SettingsButton>
        </Show>
      }
    >
      <SettingsCard class="@container">
        <ColorRow />
        <SliderRow
          label={t('mercuryTheme.strength')}
          description={t('mercuryTheme.strengthDescription')}
          value={mercurySettings().strength}
          unit="%"
          step={5}
          onChange={(strength) => updateMercurySettings({ strength })}
        />
        <SliderRow
          label={t('mercuryTheme.transparency')}
          description={t('mercuryTheme.transparencyDescription')}
          value={mercurySettings().transparency}
          unit="%"
          step={5}
          onChange={(transparency) => updateMercurySettings({ transparency })}
        />
        <SliderRow
          label={t('mercuryTheme.radius')}
          value={mercurySettings().radius}
          unit=" px"
          min={MERCURY_RADIUS_RANGE.min}
          max={MERCURY_RADIUS_RANGE.max}
          onChange={(radius) => updateMercurySettings({ radius })}
        />
        {/* Touch controls keep their size, so a phone has nothing to change. */}
        <Show when={!isTouchDevice()}>
          <SettingsRow label={t('mercuryTheme.density')} stackOnNarrow>
            <Tabs
              aria-label={t('mercuryTheme.density')}
              size="sm"
              options={densities()}
              value={mercurySettings().density}
              onChange={(density) => updateMercurySettings({ density })}
            />
          </SettingsRow>
        </Show>
      </SettingsCard>
    </SettingsSection>
  );
}
