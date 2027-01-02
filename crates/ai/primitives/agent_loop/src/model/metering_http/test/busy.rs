//! Calls a provider was too busy to take.

use super::direct::{Limited, direct_request, status};
use super::*;

fn client(transport: &Limited) -> MeteredHttpClient<Limited> {
    MeteredHttpClient::new(transport.clone(), "rox", WireProtocol::ChatCompletions)
}

/// Send one call through `client`, and say how it failed.
async fn refusal(client: &MeteredHttpClient<Limited>, streaming: bool) -> Option<u16> {
    let request = direct_request(json!("hi"));
    let error = if streaming {
        client.send_streaming(request).await.err()
    } else {
        client.send::<_, Bytes>(request).await.err()
    };
    error.map(|error| status(error).expect("the provider's refusal is kept"))
}

#[tokio::test(start_paused = true)]
async fn a_busy_provider_is_asked_again_after_a_wait() {
    for streaming in [false, true] {
        let transport = Limited::new([503, 529]);
        let started = tokio::time::Instant::now();
        assert_eq!(refusal(&client(&transport), streaming).await, None);
        assert_eq!(transport.asked().len(), 3);
        assert_eq!(started.elapsed().as_secs(), 4);
    }
}

#[tokio::test(start_paused = true)]
async fn a_provider_that_stays_busy_is_given_up_on() {
    for streaming in [false, true] {
        let transport = Limited::new([503; 4]);
        assert_eq!(refusal(&client(&transport), streaming).await, Some(503));
        assert_eq!(transport.asked().len(), 3);
    }
}

#[tokio::test(start_paused = true)]
async fn other_failures_are_reported_at_once() {
    for code in [400, 401, 429, 500, 502, 504] {
        for streaming in [false, true] {
            let transport = Limited::new([code]);
            assert_eq!(refusal(&client(&transport), streaming).await, Some(code));
            assert_eq!(transport.asked().len(), 1);
        }
    }
}

/// A failed try keeps its funds held, so a second one could be refused them.
#[tokio::test(start_paused = true)]
async fn a_call_with_funds_held_for_it_is_sent_once() {
    for streaming in [false, true] {
        let journal = Arc::new(Journal::default());
        let transport = Limited::new([503]);
        let failed = MeteringContext::new(
            FinancialMode::Activated,
            FinancialCapability::Available(journal.clone()),
            UsageContext::system(AiFeature::Chat),
            vec![ProviderSupport {
                model: ProviderModel::new("rox", "qwen/qwen3.8-27b").unwrap(),
                protocol: WireProtocol::ChatCompletions,
                input_token_ceiling: 1_000,
                output_token_ceiling: 20,
                zero_usage_is_missing: false,
            }],
        )
        .scope(refusal(&client(&transport), streaming))
        .await;
        assert_eq!(failed, Some(503));
        assert_eq!(transport.asked().len(), 1);
        assert_eq!(journal.begins.lock().unwrap().len(), 1);
    }
}
