use super::codeql;

fn rendered() -> (String, serde_yaml::Value) {
    let yaml = codeql().to_string().expect("render the workflow");
    let workflow = serde_yaml::from_str(&yaml).expect("parse the workflow");
    (yaml, workflow)
}

/// A run for every change is what kept the other checks waiting for machines.
#[test]
fn only_the_schedule_and_a_person_start_it() {
    let (_, workflow) = rendered();
    let on = workflow["on"].as_mapping().expect("triggers");
    let mut names: Vec<_> = on.keys().filter_map(|name| name.as_str()).collect();
    names.sort_unstable();
    assert_eq!(names, ["schedule", "workflow_dispatch"]);
}

#[test]
fn its_jobs_may_only_upload_findings() {
    let (yaml, workflow) = rendered();
    assert!(!yaml.contains("secrets."), "{yaml}");
    for (id, job) in workflow["jobs"].as_mapping().expect("jobs") {
        assert_eq!(
            job["permissions"],
            serde_yaml::from_str::<serde_yaml::Value>("{contents: read, security-events: write}")
                .expect("parse permissions"),
            "{id:?}"
        );
    }
}
