use super::*;

fn hosts() -> [Url; 2] {
    [
        Url::parse("https://files.example").unwrap(),
        Url::parse("https://app.example/static-file").unwrap(),
    ]
}

#[test]
fn takes_uploaded_and_inline_pictures() {
    for picture in [
        "",
        "data:image/png;base64,AAAA",
        "https://files.example/file/0199a1b2-0000-7000-8000-000000000001",
        "https://files.example/file/a.png?size=64",
        "https://app.example/static-file/file/a",
    ] {
        assert!(is_kept_in_rox(picture, &hosts()), "{picture}");
    }
}

#[test]
fn refuses_pictures_kept_elsewhere() {
    for picture in [
        "https://pictures.example/a.png",
        "http://files.example/file/a",
        "https://files.example.pictures.example/file/a",
        "https://name@files.example/file/a",
        "https://files.example/other/a",
        "https://files.example/file/",
        "https://files.example/file/../other/a",
        "https://app.example/file/a",
        "//pictures.example/a.png",
        "a.png",
    ] {
        assert!(!is_kept_in_rox(picture, &hosts()), "{picture}");
    }
}
