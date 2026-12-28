use super::*;

#[test]
fn stored_links_are_read_as_bare_urls_and_with_labels() {
    let link = |label: &str, url: &str| PublicProfileLink {
        label: label.to_owned(),
        url: url.to_owned(),
    };
    assert_eq!(
        parse_stored_links(
            r#"["https://www.example.com/me?a=1", {"label": "Blog", "url": "https://blog.example.com"}]"#
        ),
        vec![
            link("example.com", "https://www.example.com/me?a=1"),
            link("Blog", "https://blog.example.com"),
        ]
    );
    assert_eq!(
        parse_stored_links(
            r#"["https://rox.one@evil.example/", "https://evil.example\\@rox.one"]"#
        ),
        vec![
            link("evil.example", "https://rox.one@evil.example/"),
            link("evil.example", r"https://evil.example\@rox.one"),
        ]
    );
    assert!(parse_stored_links("[]").is_empty());
    assert!(parse_stored_links("not json").is_empty());
}
