use anyhow::Result;

use super::*;

#[test]
fn web_publication_waits_for_sync_protocol_support() -> Result<()> {
    let dev = crate::workflows::render_gh_workflow(deploy_on_push)()?;
    let prod = crate::workflows::render_gh_workflow(
        crate::workflows::release_production::release_production,
    )()?;

    for (environment, yaml, web_job, build_job) in [
        ("dev", dev, "deploy-web-app", "build-web-app"),
        ("prod", prod, "deploy", "build"),
    ] {
        let workflow: serde_yaml::Value = serde_yaml::from_str(&yaml)?;
        let jobs = &workflow["jobs"];
        let needs = jobs[web_job]["needs"].as_sequence().expect("dependencies");
        assert!(
            needs.contains(&serde_yaml::Value::from("deploy-sync-service")),
            "{environment} must deploy sync-service before publishing the web app"
        );
        assert!(needs.contains(&serde_yaml::Value::from(build_job)));
        assert!(
            jobs[web_job]["if"].is_null(),
            "failed sync deployment must prevent web publication"
        );
        assert!(
            jobs[build_job]["needs"].is_null(),
            "the web build should still run in parallel with deployment"
        );
    }
    Ok(())
}

#[test]
fn every_web_deploy_signs_before_publication() -> Result<()> {
    for (environment, yaml, web_job) in [
        (
            "dev",
            crate::workflows::render_gh_workflow(crate::workflows::deploy_web_app::deploy_web_app)(
            )?,
            "deploy",
        ),
        (
            "prod",
            crate::workflows::render_gh_workflow(
                crate::workflows::release_production::release_production,
            )()?,
            "deploy",
        ),
    ] {
        let workflow: serde_yaml::Value = serde_yaml::from_str(&yaml)?;
        let job = &workflow["jobs"][web_job];
        let serialized = serde_yaml::to_string(job)?;
        assert!(
            serialized.contains("sign-bundle-archive.sh dist"),
            "{environment}"
        );
        assert!(
            serialized.contains("secrets.MACOS_RELEASE_DOPPLER_TOKEN"),
            "{environment}"
        );
        let sign = serialized
            .find("sign-bundle-archive.sh")
            .expect("sign step");
        let publish = serialized
            .find("pulumi/actions")
            .expect("Pulumi publication step");
        assert!(sign < publish, "{environment} signs before publication");
    }
    Ok(())
}
