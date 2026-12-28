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

#[test]
fn browser_smoke_is_opt_in_and_keeps_the_stand_isolated() {
    let yaml = stand_check().to_string().expect("render the workflow");
    let workflow: serde_yaml::Value = serde_yaml::from_str(&yaml).expect("parse the workflow");
    let smoke = &workflow["on"]["workflow_dispatch"]["inputs"]["browser_smoke"];

    assert_eq!(smoke["type"], "boolean");
    assert_eq!(smoke["default"].as_bool(), Some(false));

    let steps = workflow["jobs"]["stand"]["steps"]
        .as_sequence()
        .expect("stand steps");
    let step = |name| {
        steps
            .iter()
            .find(|step| step["name"].as_str() == Some(name))
            .expect("named stand step")
    };
    let condition = step("Install Chromium for browser smoke")["if"]
        .as_str()
        .expect("browser install condition");
    for requirement in [
        "github.event_name == 'workflow_dispatch'",
        "inputs.browser_smoke == true",
    ] {
        assert!(condition.contains(requirement), "{condition}");
        assert!(
            step("Build, start and test the stand")["env"]["STAND_BROWSER_SMOKE"]
                .as_str()
                .unwrap()
                .contains(requirement),
            "{yaml}"
        );
    }

    let run = step("Build, start and test the stand")["run"]
        .as_str()
        .unwrap();
    assert!(run.contains("just local-e2e-rust"));
    assert!(run.contains("just local-e2e-all tests/e2e/local-smoke.spec.ts"));
    assert!(run.contains("--workers=1"));
    assert!(run.contains("--trace=off --reporter=list"));
    assert!(!yaml.contains("with-cf-tunnel"));
    assert!(
        step("Remove the stand")["if"]
            .as_str()
            .unwrap()
            .contains("always()")
    );
}
