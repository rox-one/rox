use super::*;

fn hosts() -> StaticFileHosts {
    StaticFileHosts::new(vec![
        Url::parse("https://files.example").unwrap(),
        Url::parse("https://app.example/static-file").unwrap(),
    ])
}

#[test]
fn an_uploaded_file_is_served() {
    for address in [
        "https://files.example/file/0199a1b2-0000-7000-8000-000000000001",
        "https://files.example/file/a.png?size=64",
        "https://app.example/static-file/file/a",
    ] {
        assert!(hosts().serve(&Url::parse(address).unwrap()), "{address}");
    }
}

#[test]
fn any_other_address_is_not() {
    for address in [
        "https://pictures.example/a.png",
        "http://files.example/file/a",
        "https://files.example.pictures.example/file/a",
        "https://name@files.example/file/a",
        "https://files.example/other/a",
        "https://files.example/file/",
        "https://files.example/file/../other/a",
        "https://app.example/file/a",
    ] {
        assert!(!hosts().serve(&Url::parse(address).unwrap()), "{address}");
    }
}
