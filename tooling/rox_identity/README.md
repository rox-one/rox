# Rox identity

The installed icon uses Liquid Glass Clear. Inside the app the mark follows the
theme by default: the tile takes its shade from the panel and the letters their
color from the accent, with at least 3:1 contrast. The Appearance panel can pin
Clear, Frost or Prism instead, or a named palette. The web notification icon,
colored status icon, running Dock tile, widgets and exports always use a real
material, Clear while the mark follows the theme. Installed launchers and system
monochrome templates remain stable.

## Shared mark

The mark is four equal quarter discs in a two by two grid. They only turn in
place, always forward, and come to rest as R, O and X without hover. A quarter
that looks the same in the next letter makes a full turn, so all four always
move. `identity/signature.ts` holds the poses, the turns and the tempo:
`calm` (8.04 s) is the logo, `busy` (3.72 s) is the same mark while something
loads, syncs or thinks. `identity/mark-svg.ts` writes it as an SVG that moves
without script. Times are multiples of 40 ms, the frame of the desktop packs.

The mark has three flat colors, `Finish.tones`: the left column is the stem of
R, the top right quarter its bowl and the bottom right one its violet leg. The
color belongs to the quarter, never to the letter or the moment, so nothing
changes color while it moves. Opposite quarters never share a color: a checkered
O reads as another sign. Upload, download, done and failed are strokes in the single
`ink`, 9.2 units wide with round ends in a 100-unit tile.

Boot, sign-in, onboarding, the workspace, the live mark, browser tab, running
desktop icons and website artwork share the sequence. Check a change with every
frame side by side and at 16 px. Only the background catches light. The tile
itself draws its continuous 26-unit radius. Avoid wrapping it in a second
rounded clip, outline or inset shadow.

`features/theme/utils/mark-finish.ts` turns a theme into a finish: sky, base,
ink and the three tones. A blue or gray accent keeps the website's colors; any
other accent gives the stem and the bowl its hue. The leg is violet in every
theme, lighter or darker where the tile needs it.
The finish reaches the SVG as CSS variables, so a new theme fades over 420 ms
without restarting the motion. The browser tab waits until the theme is
committed; a hover preview does not change it. Light themes with a blue accent
keep #4F91BC. The sign-in, onboarding, invite and license screens always look
light, so they pin Clear. The live mark shows its state as a badge on the tile’s
corner and no badge when idle.

Browser components share a clock and sleep during rests and while hidden. The
favicon advances separately, throttled in the background. Unread and transfer
signals sit beside the mark. The mark turns for everyone, also
with the system's reduced motion. An explicit pause, editor scrubbing and
snapshot-only surfaces can show a single pose. Browsers can throttle tab
updates or cache the first frame. Installed app icons, pinned shortcuts, push
icons and widget snapshots use the same geometry.

## Edit a sequence

Open **Appearance → Rox icon**. Choose By theme, Clear, Frost
or Prism. Under Loading
animation the mark itself, Rox, is the default loader. Choose another loop to
replace it and expand Edit steps. Select a tile to change its
symbol, outgoing effect, hold or move time in milliseconds. The horizontal
controls move the selected step in the sequence. Add inserts Play after it.
Select a step to stop at its starting pose. Drag the slider to inspect
the transition into the next step, including the last-to-first join.
Play runs just that transition. Loop or closing the editor returns to
the shared clock. With reduced motion, use the slider to inspect poses.
Save JSON before replacing a custom sequence. Import JSON restores it locally.
Reset motion restores Rox. With the main icon selected, enable Animation to
export the current sequence as SVG.

| Loop | Duration | Movement |
| --- | ---: | --- |
| [Play](rox-play.motion.svg) | 4.90 s | R, O, squircle, square, X, ↖, ↑, →, Play, triangle |
| Compass | 3.45 s | All eight directions |
| Bubble | 2.975 s | Round, square and eye variations |
| Sprint | 2.64 s | A short Play and letter sequence |
| Ripple | 3.42 s | Lens, wave and crease effects |
| Classic | 5.08 s | Original letter sequence |

## Motion

- The web mark never reacts to the pointer: the quarters move by themselves and
  the light on the tile stays still, so everyone sees the same mark. The native
  clock supplies its own bounded highlights without global pointer access.
- The loader accepts Rox One v4 JSON, up to 150,000 bytes and 40 steps. It
  validates symbol indices 0–18, effect indices 0–71, hold times 0–30 seconds
  and transition times 0.1–10 seconds. An optional material
  applies on import. The runtime uses its own stroke and palette.
  Markup, URLs and per-step colors are excluded from the player.
- Import affects the loading loop only. The intro, status, errors, approvals
  and transfers keep their own paths and durations. Reduced motion
  does not change them. The status menu pause applies to native motion.
- On supported desktop builds the status menu opens the current waiting
  or failed session. The same commands are exposed in the Dock menu when
  the runtime's application delegate has no existing Dock menu. They do
  not change task state. The colored Dock mark can show up to three
  measured progress values in independent lanes below the glyph. Older builds negotiate fewer fields.
- On macOS open **Rox Control Center** from the menu bar. Pin one group
  to the bar and select it again to hide it. Counters clear at sign-out.
  Active work and transfers run at 1.125×, 1.25× or 1.375× for 1–2, 3–7 or
  at least eight concurrent operations of the same type. Downloads without
  byte totals show direction and count. See the [native guide](../../apps/web/tauri/src-tauri/README.md)
  and [spatial components](spatial.md).

## Local verification

From an installed checkout run `node tooling/rox_identity/check.mjs`.
It runs generation checks, scoped unit tests, the desktop and touch
Playwright scenarios, the website build and the web typechecks sequentially. It reports
all failed or missing checks and returns a nonzero status on any failure.
The browser suite requires the web build toolchain, Chromium and Just.
The Apple checks remain separate. On a Mac run
`bun tooling/rox_identity/check-apple.mjs --simulator`. For a signed
widget build, use `--signed PATH.app` to check the embedded extensions.

## Generate assets

Run `bun tooling/rox_identity/export.ts` first. It writes the no-script
animated SVGs, the website tab controller, the loading preview and the
launcher master. `rox-mark-night.svg` is the boot mark for a signed-in session
with a saved dark theme; `apps/web/index.html` picks it. When mark bytes change, refresh the version on public SVG
references in the entry HTML, marketing components, prerenderer and tests
using the first 12 hex characters of the file SHA-256. Propagate matching
assets to the standalone rox.one and screens.rox.one repositories.

Use `node apps/web/tauri/src-tauri/icons/regenerate.cjs --check` to verify the
installed art without replacing assets. It compares decoded pixels for
PNG files so compression alone cannot invalidate an icon. Omit the flag
to regenerate the set from the Clear master.

From the repository root, use `bun tooling/rox_identity/products.ts OUTPUT`
with an empty output directory. It creates six main loops, one base SVG per material and a
still and animated SVG for every section, indexed by `manifest.json`. The
Appearance panel uses the same renderer to export a single section. The
product set is for export and does not overwrite navigation preferences.
A new section must have a motion track, product glyph and localized name.

Run `bun tooling/rox_identity/desktop.ts --check` and
`bun tooling/rox_identity/export.ts --check` to verify the native tracks
and site artwork. The static web notification PNGs are 256px idle frames
from the desktop renderer. Re-export them if a material changes.
Run `bun tooling/rox_identity/spatial.ts --check` to compare the Swift data.
Omit `--check` to update generated tracks and shared data. The desktop
renderer separates the contour from the tile and the status overlay.
It applies the selected colors at runtime. See the [remaining checks](../../TODO.md).

See [iOS extensions](../../apps/web/docs/ios-releases.md) for the simulator,
entitlements and signing. The widget starts with sharing disabled. Users
can opt into status or status with measurements separately for each account.
The viewer never authorizes actions from a widget.
