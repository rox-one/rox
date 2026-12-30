use super::*;

fn hosts() -> StaticFileHosts {
    StaticFileHosts::new(vec![Url::parse("https://files.example").unwrap()])
}

#[test]
fn takes_uploaded_and_inline_pictures() {
    for picture in [
        "",
        "data:image/png;base64,AAAA",
        "https://files.example/file/0199a1b2-0000-7000-8000-000000000001",
    ] {
        assert!(is_kept_in_rox(picture, &hosts()), "{picture}");
    }
}

#[test]
fn refuses_pictures_kept_elsewhere() {
    for picture in [
        "https://pictures.example/a.png",
        "https://files.example/other/a",
        "//pictures.example/a.png",
        "a.png",
    ] {
        assert!(!is_kept_in_rox(picture, &hosts()), "{picture}");
    }
}
