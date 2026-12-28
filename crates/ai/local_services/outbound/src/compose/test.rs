use super::*;

const MANIFEST: &str = r#"{
    "schema": 1, "version": "1", "project": "rox-local", "composeFiles": ["compose.yml", "/abs/more.yml"],
    "envFiles": ["values.env"], "resources": "resources.json",
    "gateway": { "image": "caddy:2", "network": "services", "httpsPort": 8443, "appDirectory": "app" }
}"#;

fn bundle() -> Bundle {
    Bundle::parse(MANIFEST).unwrap()
}

#[test]
fn reads_the_list_of_containers() {
    let answer = r#"{"Service":"postgres","State":"running","Health":"healthy","ExitCode":0}
{"Service":"redis","State":"running","Health":"","ExitCode":0}
{"Service":"kafka","State":"exited","Health":"","ExitCode":137}
{"Service":"search","State":"restarting","Health":"","ExitCode":1}
{"Service":"minio","State":"created","Health":"","ExitCode":0}
{"Service":"vault","State":"created","Health":"","ExitCode":128}
{"Service":"db","State":"paused","Health":"","ExitCode":0}
"#;
    let expected = [
        ("postgres", Probe::Healthy),
        ("redis", Probe::Running),
        ("kafka", Probe::Exited(137)),
        ("search", Probe::Restarting),
        ("minio", Probe::Starting),
        ("vault", Probe::Exited(128)),
        ("db", Probe::Unhealthy),
    ];
    let expected = expected.map(|(name, probe)| (name.to_owned(), probe));
    assert_eq!(containers(answer).unwrap(), BTreeMap::from(expected));
    assert_eq!(containers("").unwrap(), BTreeMap::new());
    assert!(containers("not json").is_err());
}

#[test]
fn every_command_names_the_installations_own_project() {
    let compose = Compose::new(Files::new("/home".into()));
    let arguments = compose.arguments(&bundle(), &["stop", "kafka"]);
    let expected = [
        "compose",
        "-p",
        "rox-local",
        "--project-directory",
        "/home/local/bundle/",
        "-f",
        "/home/local/bundle/compose.yml",
        "-f",
        "/abs/more.yml",
        "-f",
        "/home/local/gateway/compose.json",
        "--env-file",
        "/home/local/bundle/values.env",
        "stop",
        "kafka",
    ];
    assert_eq!(arguments, expected);
}

#[test]
fn the_gateway_listens_on_this_computer_only() {
    let files = Files::new("/home".into());
    let file = gateway_file(&bundle(), &files, "one", false);
    let service = &file["services"][gateway::CONTAINER];
    assert_eq!(
        service["ports"],
        json!(["127.0.0.1:8443:443", "127.0.0.1:80:80"])
    );
    assert_eq!(service["volumes"][3]["source"], "/home/local/bundle/app");
    let mounts = service["volumes"].as_array().unwrap();
    let binds = mounts.iter().filter(|mount| mount["type"] == "bind");
    assert!(binds.into_iter().all(|mount| mount["read_only"] == true));
    // A new configuration replaces the container, an equal one does not.
    assert_eq!(file, gateway_file(&bundle(), &files, "one", false));
    assert_ne!(file, gateway_file(&bundle(), &files, "two", false));
}

#[test]
fn what_the_gateway_mounts_exists_before_its_first_start() {
    let home = tempfile::tempdir().unwrap();
    let files = Files::new(home.path().to_owned());
    Compose::new(files.clone())
        .write_gateway(&bundle())
        .unwrap();
    assert!(files.status_directory().is_dir());
    assert!(files.gateway_directory().join(CADDYFILE).is_file());
}

#[test]
fn workers_do_not_wait_for_the_internet_to_start() {
    let files = Files::new("/home".into());
    let file = gateway_file(&bundle(), &files, "one", false);
    for name in ["sync_service", "ai_editing_worker"] {
        let values = &file["services"][name]["environment"];
        assert_eq!(values["WRANGLER_HIDE_BANNER"], "true", "{name}");
    }
}

#[test]
fn the_way_outside_opens_with_the_first_connection_of_the_person() {
    let home = tempfile::tempdir().unwrap();
    let files = Files::new(home.path().to_owned());
    let compose = Compose::new(files.clone());
    let mut bundle = bundle();
    bundle.connections = Some(local_services_core::bundle::Connections {
        network: "outside".to_owned(),
        containers: vec!["agent_harness_service".to_owned()],
    });
    let networks = |own: &str| {
        write(files.secrets_file(), own, Readers::Owner).unwrap();
        compose.write_gateway(&bundle).unwrap();
        let text = read(compose.gateway_path()).unwrap().unwrap();
        let file: Value = serde_json::from_str(&text).unwrap();
        file["services"]["agent_harness_service"]["networks"].clone()
    };

    assert_eq!(networks("ROXD_INTERNAL_KEY=\"abc\"\n"), Value::Null);
    assert_eq!(
        networks("# ROXD_OWN_X=1\nROXD_OWN_OPENAI_API_KEY=\n"),
        Value::Null
    );
    assert_eq!(
        networks("ROXD_OWN_OPENAI_API_KEY=abc\n"),
        json!(["outside"])
    );
}

#[test]
fn queues_answer_only_after_they_got_everything_back() {
    let files = Files::new("/home".into());
    let queues = &gateway_file(&bundle(), &files, "one", false)["services"]["localstack"];
    let test = queues["healthcheck"]["test"][1].as_str().unwrap();
    assert!(test.contains("SUCCESSFUL"), "{test}");
    let sources: Vec<_> = queues["volumes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|volume| volume["source"].as_str().unwrap())
        .collect();
    let expected = [
        "/home/local/gateway/queues.py",
        "/home/local/bundle/resources.json",
    ];
    assert_eq!(sources, expected);
}

#[test]
fn the_event_log_keeps_to_a_small_part_of_the_memory() {
    let files = Files::new("/home".into());
    let file = gateway_file(&bundle(), &files, "one", false);
    let heap = &file["services"]["kafka"]["environment"]["KAFKA_HEAP_OPTS"];
    assert_eq!(heap, "-Xms64m -Xmx256m");
}

#[cfg(unix)]
#[test]
fn an_error_keeps_the_end_of_the_message() {
    use std::os::unix::process::ExitStatusExt as _;
    let lines: Vec<String> = (0..20).map(|line| format!("line {line}\n\n")).collect();
    let output = Output {
        status: std::process::ExitStatus::from_raw(256),
        stdout: Vec::new(),
        stderr: lines.concat().into_bytes(),
    };
    let message = message(&output);
    assert_eq!(message.lines().count(), MESSAGE_LINES);
    assert!(message.ends_with("line 19"));
}
