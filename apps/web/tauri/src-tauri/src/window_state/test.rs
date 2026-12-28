use tauri::LogicalSize;
use tauri::utils::config::WindowConfig;

use super::grown_to_minimum;

fn config() -> WindowConfig {
    WindowConfig {
        min_width: Some(480.0),
        min_height: Some(560.0),
        ..Default::default()
    }
}

#[test]
fn a_window_saved_too_short_grows_only_in_height() {
    assert_eq!(
        grown_to_minimum(LogicalSize::new(1459.0, 313.0), &config()),
        Some(LogicalSize::new(1459.0, 560.0))
    );
}

#[test]
fn a_window_saved_too_narrow_grows_only_in_width() {
    assert_eq!(
        grown_to_minimum(LogicalSize::new(200.0, 900.0), &config()),
        Some(LogicalSize::new(480.0, 900.0))
    );
}

#[test]
fn a_window_at_or_above_the_minimum_is_left_alone() {
    for size in [(480.0, 560.0), (1459.0, 900.0)] {
        assert_eq!(grown_to_minimum(size.into(), &config()), None);
    }
}

#[test]
fn a_window_without_a_minimum_is_left_alone() {
    assert_eq!(
        grown_to_minimum(LogicalSize::new(10.0, 10.0), &WindowConfig::default()),
        None
    );
}
