use super::*;

const SETUP: &str = "the installation's sign-in setup";

fn values() -> Values {
    Values::new(Vec::new(), "http://rox.localhost".to_owned())
}

fn shape(service: Value) -> Result<Value> {
    let config = json!({ "services": { "one": service, "other": { "image": "x" } } });
    let shape = Shape::new(&config, &["one"].into(), &mut values(), SETUP)?;
    shape.finish(&BTreeMap::from([(
        "one".to_owned(),
        "rox-local/one:1".to_owned(),
    )]))
}

#[test]
fn a_container_leaves_the_checkout_behind() {
    let set = shape(json!({
        "image": "macro-local-runtime:abc",
        "build": { "context": "/home/dev/rox" },
        "depends_on": { "db": {} },
        "ports": [{ "target": 8080, "published": "25001" }],
        "command": ["/app/out/one"],
        "environment": { "INTERNAL_API_KEY": "local", "PORT": "8080" },
        "networks": { "services": null },
        "volumes": [
            { "type": "bind", "source": "/home/dev/rox/out", "target": "/app/out" },
            { "type": "bind", "source": "/var/run/docker.sock", "target": "/var/run/docker.sock" },
            { "type": "volume", "source": "one_data", "target": "/data" },
        ],
    }))
    .unwrap();

    assert_eq!(
        set["services"],
        json!({ "one": {
            "image": "rox-local/one:1",
            "pull_policy": "never",
            "command": ["/app/out/one"],
            "environment": { "INTERNAL_API_KEY": "${ROXD_INTERNAL_KEY:?}", "PORT": "8080" },
            "networks": { "services": null },
            "volumes": [{ "type": "volume", "source": "one_data", "target": "/data" }],
        } })
    );
    assert_eq!(set["volumes"], json!({ "one_data": {} }));
    // Only the network of link previews leads outside.
    assert_eq!(
        set["networks"],
        json!({ "services": { "internal": true }, "outside": {} })
    );
    assert!(!set.to_string().contains("/home/dev"));
}

#[test]
fn only_link_previews_reach_the_internet_unasked() {
    let networks = json!({ "networks": { "services": null } });
    let names = [
        "unfurl_service",
        "image_proxy_service",
        "document_storage_service",
    ];
    let services: Map<_, _> = names
        .map(|name| (name.to_owned(), networks.clone()))
        .into_iter()
        .collect();
    let config = json!({ "services": services });
    let images = names.map(|name| (name.to_owned(), "x".to_owned())).into();

    let shape = Shape::new(&config, &names.into(), &mut values(), SETUP).unwrap();
    let set = shape.finish(&images).unwrap();

    let outside = names.map(|name| set["services"][name]["networks"].get(OUTSIDE).is_some());
    assert_eq!(outside, [true, true, false]);
}

#[test]
fn a_mounted_file_is_written_into_the_set() {
    let file = tempfile::NamedTempFile::new().unwrap();
    std::fs::write(file.path(), "price = $5").unwrap();

    let set = shape(json!({ "volumes": [
        { "type": "bind", "source": file.path(), "target": "/etc/one.conf" },
        { "type": "bind", "source": "/home/dev/kickstart", "target": KICKSTART_DIRECTORY },
    ] }))
    .unwrap();

    assert_eq!(set["configs"]["etc-one-conf"]["content"], "price = $$5");
    let targets: Vec<_> = set["services"]["one"]["configs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|config| config["target"].as_str().unwrap())
        .collect();
    assert_eq!(targets, ["/etc/one.conf", KICKSTART_FILE]);
    assert_eq!(
        set["configs"][config_name(KICKSTART_FILE)]["content"],
        SETUP
    );
}

#[test]
fn a_setting_nobody_decided_about_stops_the_build() {
    let directory = tempfile::tempdir().unwrap();
    for service in [
        json!({ "privileged": true }),
        json!({ "volumes": [
            { "type": "bind", "source": directory.path(), "target": "/somewhere" },
        ] }),
        json!({ "environment": { "SOME_NEW_TOKEN": "x" } }),
    ] {
        let error = shape(service.clone()).unwrap_err();
        assert!(format!("{error:#}").contains("container one"), "{service}");
    }
}

#[test]
fn a_container_without_an_image_stops_the_build() {
    let config = json!({ "services": { "one": {} } });
    let shape = Shape::new(&config, &["one"].into(), &mut values(), SETUP).unwrap();
    assert!(shape.finish(&BTreeMap::new()).is_err());

    assert!(Shape::new(&config, &["two"].into(), &mut values(), SETUP).is_err());
}
