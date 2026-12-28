//! A single, always looping outline clock, plus orthogonal status overlays.
//! Sampling is done at design time. The renderer sleeps through every hold.
pub(super) mod glass;
#[cfg(target_os = "macos")]
pub(super) mod progress;
mod tracks;

#[cfg(test)]
mod test;

use super::model::Signal;
use tracks::{PERIOD_MS, SAMPLES};

pub(super) const TRAY_SIZE: u32 = tracks::TRAY_SIZE;
pub(super) const INTRO_MS: u64 = PERIOD_MS;
const LETTERS: u64 = 3;
// `letterHoldMs` of the web mark, which the packed frames are drawn from.
const HOLD_MS: u64 = 620;

#[cfg(any(target_os = "macos", test))]
const DOCK: &[u8] = include_bytes!("art/dock.bin");

#[cfg(target_os = "macos")]
const TRAY: &[u8] = include_bytes!("art/template.rgba");
#[cfg(not(target_os = "macos"))]
const TRAY: &[u8] = include_bytes!("art/tray.rgba");

const TRAY_BYTES: usize = TRAY_SIZE as usize * TRAY_SIZE as usize * 4;

fn badge(signal: Signal) -> Option<usize> {
    match signal {
        Signal::Intro | Signal::Idle => None,
        Signal::Running => Some(tracks::RUNNING),
        Signal::Waiting => Some(tracks::WAITING),
        Signal::Upload => Some(tracks::UPLOAD),
        Signal::Download => Some(tracks::DOWNLOAD),
        Signal::Success => Some(tracks::SUCCESS),
        Signal::Error => Some(tracks::ERROR),
    }
}

fn frame_index(ms: u64) -> usize {
    SAMPLES[slot(ms)]
}

fn slot(ms: u64) -> usize {
    ((ms % PERIOD_MS) * SAMPLES.len() as u64 / PERIOD_MS) as usize
}

/// A drawn letter and how strongly it shows, from 0 to 255.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub(super) struct Pose {
    index: usize,
    opacity: u8,
}

/// With `fade` nothing bends: each letter fades out in place and the next one
/// fades in. Both ways change on the same slots, so `next_change` fits both.
pub(super) fn pose(ms: u64, fade: bool) -> Pose {
    if !fade {
        return Pose {
            index: frame_index(ms),
            opacity: 255,
        };
    }
    let beat = PERIOD_MS / LETTERS;
    let at = slot(ms) as u64 * PERIOD_MS / SAMPLES.len() as u64;
    let letter = at / beat;
    // Twice the way through the change, in thousandths.
    let phase = (at % beat).saturating_sub(HOLD_MS) * 2000 / (beat - HOLD_MS);
    let next = u64::from(phase >= 1000);
    Pose {
        index: frame_index((letter + next) * beat),
        opacity: (phase.abs_diff(1000) * 255 / 1000) as u8,
    }
}

/// The template holds only the letter. Other masks hold black ink on a white
/// plate, so they fade towards the plate and keep the tile solid.
fn fade(pixels: &mut [u8], opacity: u8, template: bool) {
    if opacity == 255 {
        return;
    }
    let scale = |value: u8| ((u32::from(value) * u32::from(opacity) + 127) / 255) as u8;
    for pixel in pixels.chunks_exact_mut(4) {
        if template {
            pixel[3] = scale(pixel[3]);
        } else {
            for channel in &mut pixel[..3] {
                *channel = 255 - scale(255 - *channel);
            }
        }
    }
}

/// Invert the sample lookup at the next distinct slot. Rounding each deadline
/// independently avoids drift after a late paint. Always wake at loop wrap.
pub(super) fn next_change(ms: u64) -> u64 {
    let position = ms % PERIOD_MS;
    let count = SAMPLES.len() as u64;
    let slot = (position * count / PERIOD_MS) as usize;
    let mut next = slot + 1;
    while next < SAMPLES.len() && SAMPLES[next] == SAMPLES[slot] {
        next += 1;
    }
    (next as u64 * PERIOD_MS).div_ceil(count) - position
}

#[cfg(any(target_os = "macos", test))]
fn dock(index: usize) -> &'static [u8] {
    &DOCK[tracks::DOCK_OFFSETS[index]..tracks::DOCK_OFFSETS[index + 1]]
}

fn tray_frame(index: usize) -> &'static [u8] {
    let start = index * TRAY_BYTES;
    &TRAY[start..start + TRAY_BYTES]
}

pub(super) fn tray(signal: Signal, ms: u64, surface: glass::Surface) -> Vec<u8> {
    let pose = pose(ms, surface.fade);
    let mut pixels = tray_frame(pose.index).to_vec();
    let template = cfg!(target_os = "macos");
    fade(&mut pixels, pose.opacity, template);
    if !template {
        surface.apply(&mut pixels, TRAY_SIZE as usize, 0, ms);
    }
    if let Some(index) = badge(signal) {
        composite(&mut pixels, tray_frame(index), template);
    }
    pixels
}

// A monochrome menu-bar template has only alpha. Cut out the white glyph and
// its halo before AppKit tints it. Other targets use straight RGBA source-over.
fn composite(base: &mut [u8], overlay: &[u8], template: bool) {
    for (dst, src) in base.chunks_exact_mut(4).zip(overlay.chunks_exact(4)) {
        let alpha = u32::from(src[3]);
        if alpha == 0 {
            continue;
        }
        let behind = u32::from(dst[3]) * (255 - alpha);
        if template {
            dst[3] = ((behind + (255 - u32::from(src[0])) * alpha + 127) / 255) as u8;
        } else {
            let total = behind + alpha * 255;
            for c in 0..3 {
                let value = u32::from(src[c]) * alpha * 255 + u32::from(dst[c]) * behind;
                dst[c] = ((value + total / 2) / total) as u8;
            }
            dst[3] = ((total + 127) / 255) as u8;
        }
    }
}
