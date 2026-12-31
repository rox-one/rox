use super::*;
use ai_usage_core::{AiFeature, UsageAmount, UsageEvent};
use rox_user_id::user_id::RoxUserIdStr;

#[derive(Default)]
struct Recorded(Mutex<Vec<(u64, u64)>>);

impl UsageRecorder for Recorded {
    fn record(&self, event: UsageEvent) {
        let UsageAmount::Tokens { input, output, .. } = event.amount else {
            panic!("tokens were used");
        };
        self.0.lock().unwrap().push((input, output));
    }
}

fn used(input_tokens: u64, output_tokens: u64) -> Usage {
    Usage {
        input_tokens,
        output_tokens,
        ..Usage::new()
    }
}

/// What is recorded for a turn of `calls` that reports `total`, if it ends.
fn recorded(calls: &[Usage], total: Option<Usage>) -> Vec<(u64, u64)> {
    let recorder = Arc::new(Recorded::default());
    let user = RoxUserIdStr::try_from_email("test@rox.one").unwrap();
    let usage = CallUsage::new(
        recorder.clone(),
        UsageContext::new(AiFeature::Chat, user),
        "rox/rox-r1-max".to_owned(),
        WireProtocol::ChatCompletions,
    );
    for call in calls {
        usage.clone().call_ended(*call);
    }
    if let Some(total) = total {
        usage.turn_ended(total);
    }
    let events = recorder.0.lock().unwrap().clone();
    events
}

#[test]
fn a_stopped_turn_keeps_the_calls_that_ended() {
    assert_eq!(recorded(&[used(100, 10)], None), [(100, 10)]);
}

#[test]
fn a_call_that_ended_unseen_is_recorded_from_the_total() {
    let calls = [used(100, 10), used(200, 20)];
    assert_eq!(
        recorded(&calls, Some(used(300, 30))),
        [(100, 10), (200, 20)]
    );
    assert_eq!(
        recorded(&calls, Some(used(350, 32))),
        [(100, 10), (200, 20), (50, 2)]
    );
}

#[test]
fn calls_that_report_nothing_leave_the_turn_one_row() {
    let nothing = Usage::new();
    assert_eq!(recorded(&[nothing, nothing], Some(nothing)), [(0, 0)]);
    assert_eq!(recorded(&[nothing], Some(used(70, 7))), [(70, 7)]);
}

#[test]
fn a_total_below_its_calls_records_nothing_more() {
    assert_eq!(recorded(&[used(100, 10)], Some(used(80, 5))), [(100, 10)]);
}
