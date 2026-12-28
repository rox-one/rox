use super::stand_check;

/// Anyone may open a pull request against this public repository, and this
/// workflow runs its code.
#[test]
fn a_pull_request_gets_no_secret_and_no_write_access() {
    let yaml = stand_check().to_string().expect("render the workflow");
    let workflow: serde_yaml::Value = serde_yaml::from_str(&yaml).expect("parse the workflow");

    assert!(!yaml.contains("secrets."), "{yaml}");
    assert!(!yaml.contains("pull_request_target"), "{yaml}");
    assert_eq!(
        workflow["permissions"],
        serde_yaml::from_str::<serde_yaml::Value>("contents: read").expect("parse permissions"),
    );
    let job = &workflow["jobs"]["stand"];
    assert!(job["permissions"].is_null(), "the job widens its access");
    assert_eq!(job["steps"][0]["with"]["persist-credentials"], "false");
}

#[test]
fn the_stand_runs_on_a_free_github_machine() {
    let yaml = stand_check().to_string().expect("render the workflow");
    let workflow: serde_yaml::Value = serde_yaml::from_str(&yaml).expect("parse the workflow");

    assert_eq!(workflow["jobs"]["stand"]["runs-on"], "ubuntu-latest");
    assert!(!yaml.contains("namespace"), "{yaml}");
}
