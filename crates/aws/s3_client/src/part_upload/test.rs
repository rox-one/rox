use aws_sdk_s3::config::{BehaviorVersion, Credentials, Region, retry::RetryConfig};
use wiremock::matchers::{body_string_contains, method, path, query_param, query_param_is_missing};
use wiremock::{Mock, MockServer, ResponseTemplate};

use super::*;

const KEY: &str = "owner@example.com/doc-1/7";
/// Where the client asks for it, path-style.
const STORED_AT: &str = "/files/owner%40example.com/doc-1/7";
const OBJECT: PartUploadObject<'static> = PartUploadObject {
    bucket: "files",
    key: KEY,
    content_type: "application/pdf",
};
/// Two parts: a full one and ten bytes.
const SIZE: u64 = PART_BYTES + 10;

fn client(endpoint: &str) -> Client {
    Client::from_conf(
        aws_sdk_s3::Config::builder()
            .behavior_version(BehaviorVersion::latest())
            .region(Region::new("us-east-1"))
            .credentials_provider(Credentials::new("test", "test", None, None, "test"))
            .endpoint_url(endpoint)
            .force_path_style(true)
            .retry_config(RetryConfig::disabled())
            .build(),
    )
}

async fn run(
    server: &MockServer,
    step: PartUploadStep,
) -> Result<PartUploadAnswer, PartUploadError> {
    run_part_upload_step(&client(&server.uri()), OBJECT, step).await
}

fn complete_step() -> PartUploadStep {
    PartUploadStep::Complete {
        upload_id: "upload-1".to_owned(),
        size: SIZE,
    }
}

fn xml(status: u16, body: String) -> ResponseTemplate {
    ResponseTemplate::new(status).set_body_raw(body, "application/xml")
}

fn error(status: u16, code: &str) -> ResponseTemplate {
    xml(
        status,
        format!("<Error><Code>{code}</Code><Message>no luck with {KEY}</Message></Error>"),
    )
}

/// One page of `ListParts`, with the marker of the next page if there is one.
fn page(parts: &[(u32, u64)], next: Option<u32>) -> ResponseTemplate {
    let parts: String = parts
        .iter()
        .map(|(number, size)| {
            format!(
                "<Part><PartNumber>{number}</PartNumber><Size>{size}</Size>\
                 <ETag>&quot;etag-{number}&quot;</ETag></Part>"
            )
        })
        .collect();
    let next = next.map_or("<IsTruncated>false</IsTruncated>".to_owned(), |next| {
        format!(
            "<IsTruncated>true</IsTruncated>\
             <NextPartNumberMarker>{next}</NextPartNumberMarker>"
        )
    });
    xml(
        200,
        format!("<ListPartsResult>{parts}{next}</ListPartsResult>"),
    )
}

async fn storage_listing(answer: ResponseTemplate) -> MockServer {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path(STORED_AT))
        .and(query_param("uploadId", "upload-1"))
        .respond_with(answer)
        .mount(&server)
        .await;
    server
}

/// Answers whether the object is there, as storage does.
async fn storage_has(server: &MockServer, size: Option<u64>) {
    let answer = match size {
        Some(size) => ResponseTemplate::new(200).insert_header("content-length", size.to_string()),
        None => ResponseTemplate::new(404),
    };
    Mock::given(method("HEAD"))
        .and(path(STORED_AT))
        .respond_with(answer)
        .mount(server)
        .await;
}

#[tokio::test]
async fn a_stored_file_is_not_replaced() {
    // Nothing answers a start or a completion here, so one that was sent
    // would fail as `Storage`.
    let server = storage_listing(page(&[(1, PART_BYTES), (2, 10)], None)).await;
    storage_has(&server, Some(SIZE)).await;

    for step in [PartUploadStep::Start { size: SIZE }, complete_step()] {
        let answer = run(&server, step).await;
        assert!(
            matches!(answer, Err(PartUploadError::AlreadyStored)),
            "{answer:?}"
        );
    }
}

#[tokio::test]
async fn a_started_upload_says_how_to_cut_the_file() {
    let server = MockServer::start().await;
    storage_has(&server, None).await;
    Mock::given(method("POST"))
        .and(path(STORED_AT))
        .respond_with(xml(
            200,
            "<InitiateMultipartUploadResult><UploadId>upload-1</UploadId>\
             </InitiateMultipartUploadResult>"
                .to_owned(),
        ))
        .expect(1)
        .mount(&server)
        .await;

    assert_eq!(
        run(&server, PartUploadStep::Start { size: SIZE })
            .await
            .unwrap(),
        PartUploadAnswer::Started {
            upload_id: "upload-1".to_owned(),
            part_size: PART_BYTES,
            part_count: 2,
        }
    );
    let sent = &server.received_requests().await.unwrap()[1];
    assert_eq!(sent.headers["content-type"], "application/pdf");
}

#[tokio::test]
async fn a_link_names_its_upload_and_part_only() {
    let server = MockServer::start().await;
    let link = |part_number| PartUploadStep::Link {
        upload_id: "upload-1".to_owned(),
        size: SIZE,
        part_number,
    };

    let PartUploadAnswer::Link { presigned_url } = run(&server, link(2)).await.unwrap() else {
        panic!("expected a link");
    };
    assert!(presigned_url.contains("partNumber=2"), "{presigned_url}");
    assert!(
        presigned_url.contains("uploadId=upload-1"),
        "{presigned_url}"
    );
    // A checksum here would be that of an empty body, and refuse the part.
    assert!(!presigned_url.contains("checksum"), "{presigned_url}");

    for part_number in [0, 3] {
        assert!(matches!(
            run(&server, link(part_number)).await,
            Err(PartUploadError::Invalid(_))
        ));
    }
}

#[tokio::test]
async fn complete_hands_over_the_parts_storage_lists_page_by_page() {
    let server = MockServer::start().await;
    storage_has(&server, None).await;
    Mock::given(method("GET"))
        .and(query_param_is_missing("part-number-marker"))
        .respond_with(page(&[(1, PART_BYTES)], Some(1)))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(query_param("part-number-marker", "1"))
        .respond_with(page(&[(2, 10)], None))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(query_param("uploadId", "upload-1"))
        .and(body_string_contains("etag-1"))
        .and(body_string_contains("etag-2"))
        .respond_with(xml(
            200,
            "<CompleteMultipartUploadResult></CompleteMultipartUploadResult>".to_owned(),
        ))
        .expect(1)
        .mount(&server)
        .await;

    assert_eq!(
        run(&server, complete_step()).await.unwrap(),
        PartUploadAnswer::Completed
    );
}

#[tokio::test]
async fn a_missing_or_short_part_completes_nothing() {
    // Nothing answers a completion here, so one that was sent would fail as
    // `Storage`.
    for (parts, missing) in [
        (vec![], 2),
        (vec![(1, PART_BYTES)], 1),
        (vec![(1, PART_BYTES), (2, 9)], 1),
    ] {
        let server = storage_listing(page(&parts, None)).await;
        let answer = run(&server, complete_step()).await;
        assert!(
            matches!(answer, Err(PartUploadError::Incomplete(count)) if count == missing),
            "{parts:?}: {answer:?}"
        );
    }
}

#[tokio::test]
async fn a_repeated_complete_finds_the_object() {
    for (stored, found) in [(Some(SIZE), true), (Some(SIZE - 1), false), (None, false)] {
        let server = storage_listing(error(404, "NoSuchUpload")).await;
        storage_has(&server, stored).await;

        let answer = run(&server, complete_step()).await;
        if found {
            assert_eq!(answer.unwrap(), PartUploadAnswer::Completed);
        } else {
            assert!(matches!(answer, Err(PartUploadError::Gone)), "{answer:?}");
        }
    }
}

#[tokio::test]
async fn aborting_an_upload_that_ended_is_no_failure() {
    let server = MockServer::start().await;
    Mock::given(method("DELETE"))
        .respond_with(error(404, "NoSuchUpload"))
        .mount(&server)
        .await;

    let step = PartUploadStep::Abort {
        upload_id: "upload-1".to_owned(),
    };
    assert_eq!(run(&server, step).await.unwrap(), PartUploadAnswer::Aborted);
}

#[tokio::test]
async fn a_failure_names_storages_code_and_not_the_key() {
    let server = storage_listing(error(403, "AccessDenied")).await;
    let failure = run(&server, complete_step()).await.unwrap_err();

    let told = format!("{failure} {failure:?}");
    assert!(told.contains("AccessDenied"), "{told}");
    assert!(!told.contains("example.com"), "{told}");
}
