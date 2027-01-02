use super::*;
use reqwest::StatusCode;
use std::collections::VecDeque;

const QWEN: &str = "qwen/qwen3.8-27b";
const LARGE: &str = "openai/gpt-oss-120b";
const SMALL: &str = "openai/gpt-oss-20b";

/// Refuses with the scripted statuses in turn, then answers.
#[derive(Clone, Debug)]
pub(super) struct Limited {
    refusals: Arc<Mutex<VecDeque<StatusCode>>>,
    answers: Transport,
    asked: Arc<Mutex<Vec<String>>>,
}

impl Limited {
    pub(super) fn new(refusals: impl IntoIterator<Item = u16>) -> Self {
        Self {
            refusals: Arc::new(Mutex::new(
                refusals
                    .into_iter()
                    .map(|status| StatusCode::from_u16(status).unwrap())
                    .collect(),
            )),
            answers: Transport::new(Bytes::from_static(
                br#"{"id":"c-1","usage":{"prompt_tokens":10,"completion_tokens":5}}"#,
            )),
            asked: Arc::default(),
        }
    }

    /// Record the model asked, and refuse if the script says so.
    fn ask(&self, request: &Request<Bytes>) -> http_client::Result<()> {
        let body: Value = serde_json::from_slice(request.body()).unwrap();
        self.asked
            .lock()
            .unwrap()
            .push(body["model"].as_str().unwrap().to_owned());
        assert_eq!(
            request.headers()["authorization"],
            "Bearer key",
            "every attempt is authenticated"
        );
        match self.refusals.lock().unwrap().pop_front() {
            Some(status) => Err(http_client::Error::InvalidStatusCodeWithMessage(
                status,
                "{}".to_owned(),
            )),
            None => Ok(()),
        }
    }

    pub(super) fn asked(&self) -> Vec<String> {
        self.asked.lock().unwrap().clone()
    }
}

impl HttpClientExt for Limited {
    fn send<T, U>(
        &self,
        request: Request<T>,
    ) -> impl Future<Output = http_client::Result<Response<LazyBody<U>>>> + Send + 'static
    where
        T: Into<Bytes> + Send,
        U: From<Bytes> + Send + 'static,
    {
        let request = request.map(Into::into);
        let asked = self.ask(&request);
        let answers = self.answers.clone();
        async move {
            asked?;
            answers.send(request).await
        }
    }

    fn send_multipart<U>(
        &self,
        request: Request<MultipartForm>,
    ) -> impl Future<Output = http_client::Result<Response<LazyBody<U>>>> + Send + 'static
    where
        U: From<Bytes> + Send + 'static,
    {
        self.answers.send_multipart(request)
    }

    async fn send_streaming<T>(&self, request: Request<T>) -> http_client::Result<StreamingResponse>
    where
        T: Into<Bytes> + Send,
    {
        let request = request.map(Into::into);
        self.ask(&request)?;
        self.answers.send_streaming(request).await
    }
}

fn client(transport: &Limited) -> MeteredHttpClient<Limited> {
    MeteredHttpClient::new(transport.clone(), "groq", WireProtocol::ChatCompletions)
        .with_direct_models()
}

pub(super) fn direct_request(content: Value) -> Request<Bytes> {
    let body = json!({
        "model": QWEN,
        "messages": [{ "role": "user", "content": content }],
        "max_tokens": 10,
    });
    Request::builder()
        .uri("https://example.test/v1/chat/completions")
        .header("authorization", "Bearer key")
        .body(Bytes::from(body.to_string()))
        .unwrap()
}

pub(super) fn status(error: http_client::Error) -> Option<u16> {
    crate::model::direct::status_of(&error)
}

#[tokio::test]
async fn a_limited_model_is_followed_by_the_next() {
    let transport = Limited::new([429, 503]);
    client(&transport)
        .send::<_, Bytes>(direct_request(json!("hi")))
        .await
        .unwrap();
    assert_eq!(transport.asked(), [QWEN, LARGE, SMALL]);
}

#[tokio::test]
async fn a_limited_stream_is_followed_by_the_next() {
    let transport = Limited::new([429]);
    client(&transport)
        .send_streaming(direct_request(json!("hi")))
        .await
        .unwrap();
    assert_eq!(transport.asked(), [QWEN, LARGE]);
}

#[tokio::test]
async fn when_every_model_fails_the_first_failure_is_reported() {
    for streaming in [false, true] {
        let transport = Limited::new([429, 503, 500, 500]);
        let client = client(&transport);
        let request = direct_request(json!("hi"));
        let error = if streaming {
            client.send_streaming(request).await.err()
        } else {
            client.send::<_, Bytes>(request).await.err()
        };
        assert_eq!(status(error.unwrap()), Some(429));
        assert_eq!(transport.asked(), [QWEN, LARGE, SMALL]);
    }
}

#[tokio::test]
async fn a_refused_key_or_an_unreadable_image_tries_no_other_model() {
    let refused = Limited::new([401]);
    let error = client(&refused)
        .send::<_, Bytes>(direct_request(json!("hi")))
        .await
        .err();
    assert_eq!(status(error.unwrap()), Some(401));
    assert_eq!(refused.asked(), [QWEN]);

    let limited = Limited::new([429]);
    let image = json!([{ "type": "image_url", "image_url": { "url": "https://example.test/a" } }]);
    let error = client(&limited).send_streaming(direct_request(image)).await;
    assert_eq!(status(error.err().unwrap()), Some(429));
    assert_eq!(limited.asked(), [QWEN]);
}

#[tokio::test]
async fn a_model_direct_calls_do_not_run_on_is_never_sent() {
    let transport = Limited::new([]);
    let sent = client(&transport).send::<_, Bytes>(request()).await;
    assert!(sent.is_err());
    assert!(transport.asked().is_empty());
}

/// Each attempt is recorded under the model it ran on.
#[tokio::test]
async fn every_attempt_is_metered_as_its_own_model() {
    let journal = Arc::new(Journal::default());
    let support = |model| ProviderSupport {
        model: ProviderModel::new("groq", model).unwrap(),
        protocol: WireProtocol::ChatCompletions,
        input_token_ceiling: 1_000,
        output_token_ceiling: 20,
        zero_usage_is_missing: false,
    };
    let transport = Limited::new([429]);
    MeteringContext::new(
        FinancialMode::Activated,
        FinancialCapability::Available(journal.clone()),
        UsageContext::system(AiFeature::Chat),
        vec![support(QWEN), support(LARGE)],
    )
    .scope(async {
        client(&transport)
            .send::<_, Bytes>(direct_request(json!("hi")))
            .await
            .unwrap();
    })
    .await;
    let models: Vec<_> = journal
        .begins
        .lock()
        .unwrap()
        .iter()
        .map(|begin| begin.model.clone())
        .collect();
    assert_eq!(
        models,
        [
            ProviderModel::new("groq", QWEN).unwrap(),
            ProviderModel::new("groq", LARGE).unwrap()
        ]
    );
}
