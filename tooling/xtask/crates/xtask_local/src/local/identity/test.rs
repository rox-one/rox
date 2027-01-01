use std::os::unix::fs::PermissionsExt as _;

use super::*;

#[test]
fn jwt_secrets_are_private_stable_and_unique() {
    let directory = tempfile::tempdir().unwrap();
    let first_path = directory.path().join("first");
    let second_path = directory.path().join("second");

    let first = load_or_create_jwt_secret(&first_path).unwrap();
    let persisted = load_or_create_jwt_secret(&first_path).unwrap();
    let second = load_or_create_jwt_secret(&second_path).unwrap();

    assert_eq!(
        first, persisted,
        "one stack must keep its signing authority"
    );
    assert_ne!(
        first, second,
        "independent stacks must not share signing authority"
    );
    assert_eq!(first.len(), 64, "the secret must contain 256 random bits");
    assert_eq!(
        std::fs::metadata(first_path).unwrap().permissions().mode() & 0o777,
        0o600,
        "only the local owner may read the generated secret"
    );
}

#[test]
fn malformed_persisted_secret_is_rejected() {
    let directory = tempfile::tempdir().unwrap();
    let path = directory.path().join("jwt-secret");
    std::fs::write(&path, "known-or-truncated").unwrap();

    assert!(
        load_or_create_jwt_secret(&path).is_err(),
        "unsafe persisted state must not be silently accepted"
    );
}
