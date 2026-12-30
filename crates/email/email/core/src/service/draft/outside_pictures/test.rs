use super::*;

const UPLOAD: &str = "https://files.example/file/0199a1b2-0000-7000-8000-000000000001";

fn uploads() -> StaticFileHosts {
    StaticFileHosts::new(vec![Url::parse("https://files.example").unwrap()])
}

/// `html` as a program's save stores it over `stored`.
fn saved(html: &str, stored: Option<&str>) -> String {
    let sanitized = email_utils::sanitize_authored_html(html);
    link_outside_pictures(&sanitized, stored, &uploads()).expect("rewrites")
}

#[test]
fn a_picture_from_another_site_becomes_a_link() {
    assert_eq!(
        saved(
            r#"<p>Hi <img src="https://pictures.example/a.png?a=1&amp;b=2" alt="A &lt;b&gt; chart"></p>"#,
            None,
        ),
        r#"<p>Hi <a href="https://pictures.example/a.png?a=1&amp;b=2" rel="noopener noreferrer">A &lt;b&gt; chart</a></p>"#,
    );
    assert_eq!(
        saved(r#"<img src="http://pictures.example/a.png">"#, None),
        r#"<a href="http://pictures.example/a.png" rel="noopener noreferrer">pictures.example</a>"#,
    );
}

#[test]
fn a_linked_picture_leaves_its_text_in_the_link() {
    let body = saved(
        r#"<a href="https://site.example/"><b><img src="https://pictures.example/a.png" alt="Site"></b></a>"#,
        None,
    );
    assert!(body.contains("<b>Site</b></a>"), "got: {body}");
    assert_eq!(body.matches("<a ").count(), 1, "got: {body}");
    assert!(!body.contains("pictures.example"), "got: {body}");
}

#[test]
fn an_address_without_a_site_leaves_its_text() {
    for src in ["//pictures.example/a.png", "a.png", "/a.png"] {
        assert_eq!(
            saved(&format!(r#"<p><img src="{src}" alt="Chart"></p>"#), None),
            "<p>Chart</p>",
            "{src}"
        );
    }
}

#[test]
fn attached_and_uploaded_pictures_stay() {
    for src in ["cid:logo@mail", UPLOAD] {
        let html = format!(r#"<p><img src="{src}" alt="Logo"></p>"#);
        assert_eq!(saved(&html, None), html);
    }
}

#[test]
fn what_the_stored_draft_has_stays() {
    let stored = email_utils::sanitize_authored_html(
        r#"<div style="background-image:url(https://pictures.example/b.png)"><img src="https://pictures.example/a.png?a=1&amp;b=2"></div><div data-html-render="true" data-html="&quot;<i>x</i>&quot;"></div>"#,
    );
    assert_eq!(saved(&stored, Some(&stored)), stored);

    let added = saved(
        &format!(r#"{stored}<img src="https://pictures.example/new.png">"#),
        Some(&stored),
    );
    assert!(added.starts_with(&stored), "got: {added}");
    assert!(!added.contains(r#"<img src="https://pictures.example/new.png""#));
}

#[test]
fn styles_keep_only_what_loads_nothing() {
    for value in [
        "background:url(https://pictures.example/a.png)",
        "background-image:URL('https://pictures.example/a;b.png')",
        "background-image:image-set('https://pictures.example/a.png' 1x)",
        r"background:\75 rl(https://pictures.example/a.png)",
        "list-style:url(https://pictures.example/a.png)",
    ] {
        let body = saved(&format!(r#"<p style="color:red;{value}">x</p>"#), None);
        assert!(!body.contains("pictures.example/a.png"), "{value}: {body}");
        assert!(body.contains("color:red"), "{value}: {body}");
    }
}

#[test]
fn an_embedded_block_shows_only_the_body_it_has() {
    let body = saved(
        r#"<div data-html-render="true" data-html="&quot;&lt;img src='https://pictures.example/a.png'&gt;&quot;">Text</div>"#,
        None,
    );
    assert_eq!(body, r#"<div data-html-render="true">Text</div>"#);
}

#[test]
fn a_body_without_pictures_is_unchanged() {
    let html = r#"<p style="color:red">Hi <a href="https://site.example/" rel="noopener noreferrer">site</a></p>"#;
    assert_eq!(saved(html, None), html);
}
