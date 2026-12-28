import { formatLocale, t } from '@app/lib/i18n';
import { toast } from '@core/component/Toast/Toast';
import { ColorPickerPopover } from '@theme/components/ColorPickerPopover';
import { fromLch, toHex } from '@theme/mercury/color-math';
import { createMercuryTheme } from '@theme/mercury/create-mercury-theme';
import {
  DEFAULT_MERCURY_SETTINGS,
  isDefaultMercury,
  MERCURY_COLORS,
  MERCURY_RADIUS_RANGE,
  type MercurySettings,
} from '@theme/mercury/settings';
import {
  comparedMercurySettings,
  mercurySettings,
} from '@theme/signals/mercurySignals';
import { liveThemeMode } from '@theme/signals/themeSignals';
import {
  type ThemeCharacter,
  type ThemeDensity,
  themeCharacters,
} from '@theme/types/themeTypes';
import { getOklch, type OklchColor } from '@theme/utils/colorUtil';
import { compareMercurySettings } from '@theme/utils/themeUtils';
import { cn, RadioGroup, Slider, Tabs, Tooltip } from '@ui';
import { createMemo, createSignal, For, onCleanup } from 'solid-js';
import {
  SettingsButton,
  SettingsCard,
  SettingsRow,
  SettingsSection,
} from '../primitives';
import { createMercuryHistory } from '../primitives/mercury-history';
import { copyText } from '../rox-account/copy-text';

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

type Change = (patch: Partial<MercurySettings>) => void;

/** Any color outside the presets. */
function CustomColor(props: {
  color: string;
  isPicked: boolean;
  onChange: Change;
}) {
  // Kept apart from the setting while the picker is open: a gray written as
  // `#rrggbb` forgets its hue.
  const [picked, setPicked] = createSignal<OklchColor>(getOklch(props.color));
  const pick = (channel: Partial<OklchColor>) => {
    const next = { ...picked(), ...channel };
    setPicked(next);
    props.onChange({ color: toHex(fromLch(next)) });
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

function ColorRow(props: { onChange: Change }) {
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
      <div class="flex min-w-0 items-center gap-0.5 touch:-ml-2.5 touch:gap-0">
        <RadioGroup
          aria-label={t('mercuryTheme.color')}
          value={color()}
          onChange={(next) => props.onChange({ color: next })}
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
          onChange={props.onChange}
        />
      </div>
    </SettingsRow>
  );
}

/** A window in miniature, painted with what a character makes of the person's
 *  own color and strength. */
function CharacterPreview(props: { character: ThemeCharacter }) {
  const tokens = createMemo(
    () =>
      createMercuryTheme(liveThemeMode(), {
        ...mercurySettings(),
        character: props.character,
      }).colorTokens
  );
  return (
    <span
      aria-hidden="true"
      class="flex h-24 w-full overflow-hidden rounded-md"
      style={{
        background: `radial-gradient(90% 120% at 10% 0, ${tokens()['backdrop-top']}, transparent), radial-gradient(70% 90% at 104% 104%, ${tokens()['backdrop-far']}, transparent), ${tokens()['surface-0']}`,
      }}
    >
      <span
        class="flex w-7 shrink-0 flex-col items-center gap-1.5 pt-3"
        style={{
          background: `linear-gradient(to bottom, ${tokens()['rail-top']}, ${tokens()['rail-foot']})`,
        }}
      >
        <span
          class="size-2.5 rounded-[3px]"
          style={{ background: tokens()['rail-active'] }}
        />
        <For each={[0, 1, 2]}>
          {() => (
            <span
              class="size-1 rounded-full opacity-60"
              style={{ background: tokens()['rail-ink-muted'] }}
            />
          )}
        </For>
      </span>
      <span
        class="my-2 mr-3 flex min-w-0 flex-1 flex-col gap-1.5 rounded-[5px] p-2 shadow-sm"
        style={{
          background: tokens()['surface-1'],
          'border-top': `1px solid ${tokens().reflection}`,
        }}
      >
        <span
          class="flex h-5 items-end justify-end rounded-[4px] p-1 shadow-xs"
          style={{ background: tokens()['surface-2'] }}
        >
          <span
            class="h-1.5 w-4 rounded-full"
            style={{ background: tokens()['button-primary'] }}
          />
        </span>
        <span
          class="flex flex-1 flex-col justify-center gap-1.5 rounded-[4px] px-1.5"
          style={{ background: tokens().well }}
        >
          <For each={['w-4/5', 'w-3/5']}>
            {(width) => (
              <span
                class={cn('h-0.5 rounded-full opacity-50', width)}
                style={{ background: tokens()['content-2'] }}
              />
            )}
          </For>
        </span>
      </span>
    </span>
  );
}

function CharacterRow(props: {
  ref: (group: HTMLDivElement) => void;
  onChange: Change;
}) {
  const texts = createMemo(() => ({
    silver: {
      name: t('mercuryTheme.silver'),
      about: t('mercuryTheme.silverDescription'),
    },
    polar: {
      name: t('mercuryTheme.polar'),
      about: t('mercuryTheme.polarDescription'),
    },
    prism: {
      name: t('mercuryTheme.prism'),
      about: t('mercuryTheme.prismDescription'),
    },
  }));
  return (
    <div ref={props.ref} class="p-3">
      <RadioGroup
        variant="cards"
        aria-label={t('mercuryTheme.character')}
        value={mercurySettings().character}
        onChange={(next) => {
          const character = themeCharacters.find((known) => known === next);
          if (character) props.onChange({ character });
        }}
        class="grid grid-cols-1 gap-2.5 @[460px]:grid-cols-3"
      >
        <For each={themeCharacters}>
          {(character) => (
            <RadioGroup.Item
              value={character}
              class="min-w-0 flex-col gap-2 p-2 data-checked:border-accent data-checked:bg-card data-checked:bg-none data-checked:ring-1 data-checked:ring-accent"
            >
              <CharacterPreview character={character} />
              <span class="flex w-full items-start gap-2 px-0.5">
                <RadioGroup.ItemControl class="mt-0.5">
                  <RadioGroup.ItemIndicator />
                </RadioGroup.ItemControl>
                <RadioGroup.ItemLabel class="flex min-w-0 flex-col after:absolute after:inset-0">
                  <span class="text-sm font-medium text-ink">
                    {texts()[character].name}
                  </span>
                  <span class="text-xs text-ink-muted">
                    {texts()[character].about}
                  </span>
                </RadioGroup.ItemLabel>
              </span>
            </RadioGroup.Item>
          )}
        </For>
      </RadioGroup>
    </div>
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
  let first: HTMLDivElement | undefined;
  const history = createMercuryHistory();
  const isComparing = () => comparedMercurySettings() !== undefined;
  const change: Change = (patch) => {
    compareMercurySettings();
    history.change(patch);
  };
  onCleanup(() => compareMercurySettings());
  const densities = createMemo<{ value: ThemeDensity; label: string }[]>(() => [
    { value: 'compact', label: t('mercuryTheme.compact') },
    { value: 'loose', label: t('mercuryTheme.loose') },
  ]);
  const isDefault = () => isDefaultMercury(mercurySettings());
  // A disabled button loses focus, so it moves to the first setting.
  const focusFirst = () =>
    first?.querySelector<HTMLInputElement>('input:checked')?.focus();
  const reset = () => {
    change(DEFAULT_MERCURY_SETTINGS);
    focusFirst();
  };
  const undo = () => {
    compareMercurySettings();
    history.undo();
    if (!history.canUndo()) focusFirst();
  };
  const copy = async () => {
    const isCopied = await copyText(JSON.stringify(mercurySettings(), null, 2));
    if (isCopied) toast.success(t('mercuryTheme.copied'));
    else toast.failure(t('mercuryTheme.copyFailed'));
  };

  return (
    <SettingsSection
      title={t('mercuryTheme.title')}
      target="Mercury"
      description={t('mercuryTheme.description')}
      actions={
        <div class="flex flex-wrap items-center gap-1.5">
          <SettingsButton
            size="sm"
            disabled={!history.canUndo()}
            onClick={undo}
          >
            {t('mercuryTheme.undo')}
          </SettingsButton>
          <SettingsButton
            size="sm"
            aria-pressed={isComparing()}
            disabled={isDefault()}
            onClick={() =>
              compareMercurySettings(
                isComparing() ? undefined : DEFAULT_MERCURY_SETTINGS
              )
            }
          >
            {isComparing()
              ? t('mercuryTheme.showOwn')
              : t('mercuryTheme.compare')}
          </SettingsButton>
          <SettingsButton size="sm" onClick={copy}>
            {t('mercuryTheme.copy')}
          </SettingsButton>
          <SettingsButton size="sm" disabled={isDefault()} onClick={reset}>
            {t('mercuryTheme.reset')}
          </SettingsButton>
        </div>
      }
    >
      <SettingsCard class="@container">
        <CharacterRow
          ref={(element) => {
            first = element;
          }}
          onChange={change}
        />
        <ColorRow onChange={change} />
        <SliderRow
          label={t('mercuryTheme.strength')}
          target="Mercury color strength"
          description={t('mercuryTheme.strengthDescription')}
          value={mercurySettings().strength}
          format={formatPercent}
          step={5}
          onChange={(strength) => change({ strength })}
        />
        <SliderRow
          label={t('mercuryTheme.transparency')}
          target="Mercury transparency"
          description={t('mercuryTheme.transparencyDescription')}
          value={mercurySettings().transparency}
          format={formatPercent}
          step={5}
          onChange={(transparency) => change({ transparency })}
        />
        <SliderRow
          label={t('mercuryTheme.radius')}
          target="Mercury rounding"
          value={mercurySettings().radius}
          format={formatPixels}
          min={MERCURY_RADIUS_RANGE.min}
          max={MERCURY_RADIUS_RANGE.max}
          onChange={(radius) => change({ radius })}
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
            onChange={(density) => change({ density })}
          />
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}
