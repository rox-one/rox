use super::*;
use crate::config::owner::test::OTHER_WITH_IDENTITY;

const PAIRED_CONFIG: &str = r#"
# https://app.rox.one
[credentials]
harness_id = "00000000-0000-0000-0000-0000004a125a"
token = "mhns_secret"

[harness]
command = "claude-code-acp"

[workspace]
path = "/work/project"
"#;

const UNPAIRED_CONFIG: &str = r#"
# https://app.rox.one
[harness]
command = "opencode"
args = ["acp"]

[workspace]
path = "/work/other"
"#;

#[test]
fn profile_names_are_lowercase_letters_digits_dashes_and_underscores() {
    assert_eq!(
        "work".parse::<ProfileName>().expect("valid").to_string(),
        "work"
    );
    assert_eq!(
        "build_box-2"
            .parse::<ProfileName>()
            .expect("valid")
            .to_string(),
        "build_box-2"
    );
    assert!("Work".parse::<ProfileName>().is_err());
    assert!("".parse::<ProfileName>().is_err());
    assert!("../work".parse::<ProfileName>().is_err());
    assert!("my work".parse::<ProfileName>().is_err());
}

#[test]
fn a_second_runtime_is_offered_the_host_name_numbered_from_two() {
    let home = tempfile::tempdir().expect("home");
    let macrod_home = MacrodHome::at(home.path());

    assert_eq!(
        macrod_home.suggested_profile("Build-Box.local").to_string(),
        "build-box-local-2"
    );

    std::fs::create_dir(home.path().join("profiles")).expect("profiles");
    std::fs::write(
        home.path().join("profiles").join("build-box-local-2.toml"),
        UNPAIRED_CONFIG,
    )
    .expect("taken profile");
    assert_eq!(
        macrod_home.suggested_profile("Build-Box.local").to_string(),
        "build-box-local-3"
    );
    assert_eq!(macrod_home.suggested_profile("???").to_string(), "roxd-2");
}

#[test]
fn a_profile_pairs_under_the_machine_name_and_the_profile() {
    let home = MacrodHome::at(Path::new("/home/someone/.roxd"));

    assert_eq!(
        ConfigSelection::default_in(&home).pairing_name("build-box"),
        "build-box"
    );
    assert_eq!(
        ConfigSelection::profile_in(&home, "work".parse().expect("profile name"))
            .pairing_name("build-box"),
        "build-box · work"
    );
    assert_eq!(
        ConfigSelection::profile_in(&home, "work".parse().expect("profile name")).path,
        PathBuf::from("/home/someone/.roxd/profiles/work.toml")
    );
}

#[test]
fn the_profile_prompt_takes_the_suggestion_a_valid_name_or_gives_up_at_end_of_input() {
    let served = Path::new("/home/someone/.roxd/roxd.toml");
    let suggestion: ProfileName = "build-box-2".parse().expect("profile name");

    let mut output = Vec::new();
    let chosen =
        ask_for_profile(served, &suggestion, &mut "\n".as_bytes(), &mut output).expect("prompt");
    assert_eq!(chosen, Some(suggestion.clone()));
    assert_eq!(
        String::from_utf8(output).expect("utf-8"),
        "Another roxd is already running with /home/someone/.roxd/roxd.toml.\n\
         Start another machine on this computer under a new profile (Ctrl-C to cancel).\n\
         Profile name [build-box-2]: "
    );

    let mut output = Vec::new();
    let chosen = ask_for_profile(
        served,
        &suggestion,
        &mut "Side Project\nside\n".as_bytes(),
        &mut output,
    )
    .expect("prompt");
    assert_eq!(chosen, Some("side".parse().expect("profile name")));
    assert!(
        String::from_utf8(output)
            .expect("utf-8")
            .contains("`Side Project` is not a profile name")
    );

    let chosen =
        ask_for_profile(served, &suggestion, &mut "".as_bytes(), &mut Vec::new()).expect("prompt");
    assert_eq!(chosen, None);
}

#[test]
fn profiles_lists_the_default_and_each_profile_with_pairing_and_whether_it_runs() {
    let home = tempfile::tempdir().expect("home");
    std::fs::write(home.path().join("roxd.toml"), PAIRED_CONFIG).expect("default config");
    let profiles = home.path().join("profiles");
    std::fs::create_dir(&profiles).expect("profiles");
    std::fs::write(profiles.join("work.toml"), UNPAIRED_CONFIG).expect("work profile");
    std::fs::write(profiles.join("broken.toml"), "[harness").expect("broken profile");
    std::fs::write(profiles.join("Not A Profile.toml"), UNPAIRED_CONFIG).expect("stray file");
    std::fs::write(profiles.join("notes.txt"), "").expect("stray file");
    let _running = config::lock(&profiles.join("work.toml")).expect("work lock");

    let listed = list(&MacrodHome::at(home.path())).expect("list");

    assert_eq!(
        listed,
        vec![
            ListedConfig {
                profile: None,
                path: home.path().join("roxd.toml"),
                pairing: Pairing::Paired(HarnessId::TEST_A),
                serving: Serving::Stopped,
            },
            ListedConfig {
                profile: Some("broken".parse().expect("profile name")),
                path: profiles.join("broken.toml"),
                pairing: Pairing::Invalid,
                serving: Serving::Stopped,
            },
            ListedConfig {
                profile: Some("work".parse().expect("profile name")),
                path: profiles.join("work.toml"),
                pairing: Pairing::NotPaired,
                serving: Serving::Running,
            },
        ]
    );
}

#[test]
fn profiles_renders_an_aligned_table() {
    let rendered = render(&[
        ListedConfig {
            profile: None,
            path: PathBuf::from("/home/someone/.roxd/roxd.toml"),
            pairing: Pairing::NoConfig,
            serving: Serving::Stopped,
        },
        ListedConfig {
            profile: Some("work".parse().expect("profile name")),
            path: PathBuf::from("/home/someone/.roxd/profiles/work.toml"),
            pairing: Pairing::Paired(HarnessId::TEST_A),
            serving: Serving::Running,
        },
    ]);

    assert_eq!(
        rendered,
        "PROFILE    MACROD   HARNESS                               CONFIG\n\
         (default)  stopped  no config                             /home/someone/.roxd/roxd.toml\n\
         work       running  00000000-0000-0000-0000-0000004a125a  /home/someone/.roxd/profiles/work.toml\n"
    );
}

#[test]
fn profiles_lists_another_programs_config_as_not_rox_and_not_running() {
    let user = tempfile::tempdir().expect("user");
    let home = user.path().join(".roxd");
    std::fs::create_dir(&home).expect("home");
    let path = home.join("roxd.toml");
    std::fs::write(&path, OTHER_WITH_IDENTITY).expect("other config");
    let _other_running = config::lock(&path).expect("lock");

    let listed = list(&MacrodHome::at(&home)).expect("list");

    assert_eq!(
        listed,
        [ListedConfig {
            profile: None,
            path,
            pairing: Pairing::Foreign,
            serving: Serving::Stopped,
        }]
    );
    assert!(render(&listed).contains("not a Rox config"));
}
