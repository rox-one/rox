use super::*;
use std::collections::BTreeSet;

#[test]
fn every_status_keeps_every_symbol_and_returns_to_the_start() {
    let mut seen = BTreeSet::new();
    for signal in [
        Signal::Idle,
        Signal::Running,
        Signal::Waiting,
        Signal::Upload,
        Signal::Download,
        Signal::Success,
        Signal::Error,
    ] {
        let at = |ms| tray(signal, ms, glass::Surface::default());
        for [t, ..] in BEATS.iter().copied() {
            assert!(seen.insert(at(t)), "{signal:?} at {t}");
            assert_eq!(at(t), at(t + PERIOD_MS));
        }
    }
    assert_eq!(frame_index(u64::MAX), frame_index(u64::MAX % PERIOD_MS));
}

#[test]
fn native_deadlines_skip_holds_and_never_drift_after_a_slow_paint() {
    let mut next = 3 * PERIOD_MS;
    for ms in (0..next).rev() {
        if frame_index(ms) != frame_index(ms + 1) {
            next = ms + 1;
        }
        assert_eq!(next_change(ms), next - ms, "at {ms}");
    }
    assert!(next_change(u64::MAX) > 0);
}

#[test]
fn reduced_motion_fades_between_whole_symbols_on_the_same_deadlines() {
    let whole: Vec<_> = BEATS
        .iter()
        .map(|[start, ..]| frame_index(*start))
        .collect();
    let mut shown = BTreeSet::new();
    let mut lowest = 255;
    let mut ms = 0;
    while ms < PERIOD_MS {
        let now = pose(ms, true);
        assert!(whole.contains(&now.index), "bent symbol at {ms}");
        shown.insert(now.index);
        lowest = lowest.min(now.opacity);
        let wake = ms + next_change(ms);
        for t in ms..wake {
            assert_eq!(pose(t, true), now, "missed change at {t}");
        }
        // A symbol is replaced only while it is faint.
        let next = pose(wake, true);
        assert!(next.index == now.index || next.opacity.max(now.opacity) < 80);
        ms = wake;
    }
    assert_eq!(shown.len(), BEATS.len());
    assert!(lowest < 40);
    for [start, hold, _] in BEATS.iter().copied() {
        for t in [start, start + hold / 2, start + hold - 1] {
            assert_eq!(pose(t, true), pose(t, false), "resting symbol at {t}");
        }
    }
}

#[test]
fn a_fading_letter_never_changes_the_tile_around_it() {
    // Ink, plate, outside the tile.
    let mask = [0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 0];
    let mut half = mask;
    fade(&mut half, 128, false);
    assert_eq!(
        half,
        [127, 127, 127, 255, 255, 255, 255, 255, 255, 255, 255, 0]
    );
    let mut letter = [0, 0, 0, 255, 0, 0, 0, 0];
    fade(&mut letter, 128, true);
    assert_eq!(letter, [0, 0, 0, 128, 0, 0, 0, 0]);
    let mut full = mask;
    fade(&mut full, 255, false);
    assert_eq!(full, mask);
}

#[test]
fn all_generated_frames_and_badges_fit_the_native_packs() {
    let mut seen = BTreeSet::new();
    for (slot, expected) in SAMPLES.iter().enumerate() {
        let elapsed = (slot as u64 * PERIOD_MS).div_ceil(SAMPLES.len() as u64);
        assert_eq!(frame_index(elapsed), *expected);
        seen.insert(*expected);
    }
    let template = include_bytes!("template.rgba");
    assert_eq!(template.len(), TRAY.len());
    for &i in &seen {
        let start = i * TRAY_BYTES;
        let frame = &template[start..start + TRAY_BYTES];
        assert!(frame.chunks_exact(4).all(|px| px[..3] == [0; 3]));
        assert!(frame.chunks_exact(4).any(|px| px[3] == 255));
        assert_eq!(frame[3], 0);
    }
    for signal in [
        Signal::Running,
        Signal::Waiting,
        Signal::Upload,
        Signal::Download,
        Signal::Success,
        Signal::Error,
    ] {
        assert!(seen.insert(badge(signal).expect("status overlay")));
    }
    assert_eq!(seen.len() + 1, tracks::DOCK_OFFSETS.len());
    assert_eq!(tracks::DOCK_OFFSETS.last(), Some(&DOCK.len()));
    assert_eq!(seen.len() * TRAY_BYTES, TRAY.len());
    for index in seen {
        let png = dock(index);
        assert!(png.starts_with(b"\x89PNG\r\n\x1a\n"));
        assert_eq!(&png[16..26], &[0, 0, 1, 0, 0, 0, 1, 0, 8, 6]);
    }
}

#[test]
fn reflections_never_shade_the_letter_or_add_a_dark_border() {
    use super::super::model::Material;
    for (material, expected) in [
        (Material::Clear, tracks::CLEAR.inks),
        (Material::Frost, tracks::FROST.inks),
        (Material::Prism, tracks::PRISM.inks),
    ] {
        let surface = glass::Surface {
            material,
            reflections: true,
            fade: false,
        };
        for ms in (0..PERIOD_MS).step_by(200) {
            let frame = frame_index(ms);
            let expected = expected[frame];
            let mut pixels = [0, 0, 0, 255, 0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 255];
            surface.apply(&mut pixels, 2, 0, ms, frame);
            assert_eq!(pixels[..3], expected);
            assert_eq!(pixels[12..15], expected);
            assert_eq!(pixels[4..8], [0; 4]);
            assert!(pixels[8] > expected[0]);
        }
    }
}

#[cfg(target_os = "macos")]
#[test]
fn measured_lanes_are_independent_and_progress_never_freezes_the_mark() {
    let surface = glass::Surface::default();
    let render = |values: &[u8], ms| progress::render(values, surface, Signal::Running, ms);
    let before = dock(0).to_vec();
    let mut seen = BTreeSet::new();
    for values in [
        [0, 0, 0],
        [100, 0, 0],
        [0, 100, 0],
        [0, 0, 100],
        [100, 100, 100],
    ] {
        for ms in [0, PERIOD_MS / 3, 2 * PERIOD_MS / 3] {
            assert!(seen.insert(render(&values, ms).expect("three measurements")));
        }
    }
    assert!(render(&[], 0).is_some());
    assert!(render(&[1, 2, 3, 4], 0).is_none());
    assert_eq!(dock(0), before);
}

#[cfg(target_os = "macos")]
#[test]
fn only_matching_frames_can_be_reused_after_progress_or_alert_changes() {
    use std::sync::Arc;
    let mut frames = progress::Frames::default();
    let surface = glass::Surface::default();
    let mut get = |value, signal, ms| {
        frames
            .get(&[value], surface, signal, ms)
            .expect("valid frame")
    };
    let plan = get(64, Signal::Running, 0);
    let repeat = get(64, Signal::Running, PERIOD_MS);
    assert!(Arc::ptr_eq(&plan, &repeat));
    let changed = get(65, Signal::Running, 0);
    assert_ne!(plan, changed);
    let transfer = get(65, Signal::Upload, 0);
    assert_ne!(changed, transfer);
    assert_eq!(plan, get(64, Signal::Running, 0));
}
