//! What a local stack says about itself in the hosted Grafana, while `services =
//! true` in the local telemetry settings asks for its telemetry there
//! (`xtask_local_telemetry::forwarding`): the instance every service names, and
//! the dashboard link in the summary.
//!
//! The runner does not start the `grafana-forwarder` container
//! (`docker/docker-compose.yml`), nor point the lgtm collector at it.

use xtask_local_telemetry::{Forwarding, Paths};

use super::instance::Instance;

#[cfg(test)]
mod test;

/// The run_local dashboard, which filters by machine; the default endpoint's.
const DASHBOARD_URL: &str = "https://grafana.macro-internal.com/d/macro-run-local";
/// The resource attribute naming the instance a service belongs to.
const INSTANCE_ATTRIBUTE: &str = "macro.local.instance";

/// `OTEL_RESOURCE_ATTRIBUTES` for `instance`'s services while forwarding is on,
/// so the hosted Grafana can tell this machine's stacks apart: `existing`, the
/// value the env already has, plus the instance.
pub(super) fn resource_attributes(instance: &Instance, existing: Option<&str>) -> Option<String> {
    let paths = Paths::for_user()?;
    Forwarding::load(&paths).ok().flatten()?;
    Some(with_instance(existing, instance.name()))
}

/// `existing` resource attributes with the instance attribute added.
fn with_instance(existing: Option<&str>, instance: &str) -> String {
    let attribute = format!("{INSTANCE_ATTRIBUTE}={instance}");
    match existing.map(str::trim).filter(|value| !value.is_empty()) {
        Some(existing) => format!("{existing},{attribute}"),
        None => attribute,
    }
}

/// The run_local dashboard filtered to this machine, while forwarding to the
/// default endpoint is on.
pub(super) fn dashboard_url() -> Option<String> {
    let paths = Paths::for_user()?;
    let forwarding = Forwarding::load(&paths).ok().flatten()?;
    (forwarding.endpoint() == xtask_local_telemetry::config::DEFAULT_ENDPOINT).then(|| {
        format!(
            "{DASHBOARD_URL}?var-machine={}",
            forwarding.machine().as_str()
        )
    })
}
