use super::*;

#[test]
fn the_app_is_opened_without_a_port_when_the_usual_one_is_free() {
    assert_eq!(origin(80), "http://rox.localhost");
    assert_eq!(origin(8080), "http://rox.localhost:8080");
}

#[test]
fn every_container_of_the_catalog_but_the_gateway_is_taken() {
    let containers = containers();

    assert!(!containers.contains(gateway::CONTAINER));
    assert!(containers.contains("document_storage_service"));
    assert!(CONNECTED.iter().all(|name| containers.contains(name)));
    for (id, job) in PREPARE {
        assert!(containers.contains(job));
        assert!(!id.service().containers.is_empty());
    }
}

#[test]
fn features_come_as_the_local_stack_has_them() {
    let flags = flags().unwrap();
    let flags = flags["flags"].as_object().unwrap();

    assert!(!flags.is_empty());
    assert!(flags.values().all(Value::is_boolean));
}

#[test]
fn containers_with_one_image_share_its_name() {
    let images = BTreeMap::from([
        ("authentication-service".to_owned(), "server".to_owned()),
        ("document_storage_service".to_owned(), "server".to_owned()),
        ("sync_service".to_owned(), "sync:abc".to_owned()),
    ]);

    assert_eq!(
        own_names(&images, "7"),
        BTreeMap::from([
            (
                "server".to_owned(),
                "rox-local/authentication-service:7".to_owned()
            ),
            ("sync:abc".to_owned(), "rox-local/sync-service:7".to_owned()),
        ])
    );
}

#[test]
fn an_image_is_given_for_a_named_container() {
    assert_eq!(
        container_image("search=opensearch:1"),
        Ok(("search".to_owned(), "opensearch:1".to_owned()))
    );
    for text in ["search", "=opensearch", "search="] {
        assert!(container_image(text).is_err(), "{text}");
    }
}

#[test]
fn checksums_name_files_as_the_manifest_does() {
    let directory = tempfile::tempdir().unwrap();
    std::fs::create_dir(directory.path().join("routes")).unwrap();
    std::fs::write(directory.path().join("routes/storage.caddy"), "abc").unwrap();

    let found = checksums(directory.path()).unwrap();

    // SHA-256 of "abc", from FIPS 180-2.
    let expected = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    assert_eq!(found["routes/storage.caddy"], expected);
    assert_eq!(found.len(), 1);
}
