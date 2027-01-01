use super::*;

#[test]
fn a_host_is_read_the_way_people_paste_it() {
    for (pasted, origin) in [
        ("gitlab.com", "https://gitlab.com"),
        (" https://GitLab.com/ ", "https://gitlab.com"),
        (
            "https://git.example.org/team/app/-/issues/7?x=1",
            "https://git.example.org",
        ),
        ("git.example.org:8443", "https://git.example.org:8443"),
    ] {
        assert_eq!(GitlabHost::parse(pasted).unwrap().as_str(), origin);
    }
}

#[test]
fn a_host_that_is_not_public_https_is_refused() {
    for refused in [
        "",
        "http://gitlab.com",
        "ftp://gitlab.com",
        "https://person@[2606:4700::1]",
        "localhost",
        "https://127.0.0.1",
        "https://2130706433",
        "https://169.254.169.254/latest/meta-data",
        "https://10.0.0.4",
        "https://[::1]",
        "https://[::ffff:10.0.0.4]",
    ] {
        assert!(
            matches!(GitlabHost::parse(refused), Err(GitlabError::InvalidHost)),
            "{refused:?} must be refused"
        );
    }
}

#[test]
fn a_token_is_trimmed_checked_for_shape_and_never_printed() {
    let token = GitlabToken::parse("  glpat-0123456789abcdefghij\n").unwrap();
    assert_eq!(token.expose(), "glpat-0123456789abcdefghij");
    assert!(!format!("{token:?}").contains("glpat"));

    let too_long = "a".repeat(1025);
    for refused in [
        "",
        "short",
        "glpat-0123456789 abcdefghij",
        "glpat-0123456789\r\nX-Header: 1",
        too_long.as_str(),
    ] {
        assert!(matches!(
            GitlabToken::parse(refused),
            Err(GitlabError::MalformedToken)
        ));
    }
}
