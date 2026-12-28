use std::{collections::BTreeMap, convert::Infallible, sync::Mutex};

use super::*;
use crate::status::{Probe, Probes, State};

#[derive(Debug, thiserror::Error)]
#[error("refused")]
struct Refused;

/// Runs containers in memory.
#[derive(Default)]
struct FakeRuntime {
    running: Mutex<BTreeMap<String, Probe>>,
    refuse_start_of: Option<ServiceId>,
    refuse_fill: bool,
    refuse_preparing: Option<ServiceId>,
    fills: Mutex<u32>,
}

impl FakeRuntime {
    fn set(&self, services: &[ServiceId], probe: Probe) {
        let mut running = self.running.lock().unwrap();
        for name in services
            .iter()
            .flat_map(|service| service.service().containers)
        {
            running.insert((*name).to_owned(), probe);
        }
    }
}

impl FakeRuntime {
    fn failing(&self, services: &[ServiceId]) -> Vec<ServiceId> {
        let running = self.running.lock().unwrap();
        let fails = |service: &ServiceId| {
            let probes = service.service().containers.iter();
            let mut probes = probes.filter_map(|name| running.get(*name));
            probes.any(|probe| matches!(probe, Probe::Restarting | Probe::Unhealthy))
        };
        services.iter().copied().filter(fails).collect()
    }
}

impl ServiceRuntime for FakeRuntime {
    type Err = Refused;

    async fn probe(&self, _: &Bundle) -> Result<Probes, Refused> {
        Ok(Some(self.running.lock().unwrap().clone()))
    }

    async fn start(&self, _: &Bundle, services: &[ServiceId]) -> Result<(), Refused> {
        // Compose judges a container that is already up by its old answers.
        let failing = self.failing(services);
        let refused = |service: &ServiceId| {
            self.refuse_start_of == Some(*service) || failing.contains(service)
        };
        let started: Vec<ServiceId> = services.iter().copied().filter(|s| !refused(s)).collect();
        self.set(&started, Probe::Healthy);
        if services.iter().any(refused) {
            return Err(Refused);
        }
        Ok(())
    }

    async fn prepare(&self, _: &Bundle, service: ServiceId) -> Result<(), Refused> {
        assert!(service.runs(&self.running.lock().unwrap()));
        if self.refuse_preparing == Some(service) {
            Err(Refused)
        } else {
            Ok(())
        }
    }

    async fn fill_search(&self, _: &Bundle) -> Result<(), Refused> {
        *self.fills.lock().unwrap() += 1;
        if self.refuse_fill {
            Err(Refused)
        } else {
            Ok(())
        }
    }

    async fn stop(&self, _: &Bundle, services: &[ServiceId]) -> Result<(), Refused> {
        self.set(services, Probe::Exited(143));
        Ok(())
    }
}

/// Files in memory.
#[derive(Default)]
struct FakeStore {
    bundle: Option<String>,
    choice: Mutex<Option<String>>,
    formats: Mutex<Option<String>>,
    published: Mutex<Option<Report>>,
}

impl Store for FakeStore {
    type Err = Infallible;

    fn bundle(&self) -> Result<Option<String>, Infallible> {
        Ok(self.bundle.clone())
    }
    fn choice(&self) -> Result<Option<String>, Infallible> {
        Ok(self.choice.lock().unwrap().clone())
    }
    fn set_choice(&self, text: &str) -> Result<(), Infallible> {
        *self.choice.lock().unwrap() = Some(text.to_owned());
        Ok(())
    }
    fn data_formats(&self) -> Result<Option<String>, Infallible> {
        Ok(self.formats.lock().unwrap().clone())
    }
    fn set_data_formats(&self, text: &str) -> Result<(), Infallible> {
        *self.formats.lock().unwrap() = Some(text.to_owned());
        Ok(())
    }
    fn publish(&self, report: &Report) -> Result<(), Infallible> {
        *self.published.lock().unwrap() = Some(report.clone());
        Ok(())
    }
    fn now(&self) -> u64 {
        7
    }
}

fn manifest(text_format: &str) -> String {
    format!(
        r#"{{"schema":1,"version":"1","project":"p","composeFiles":[],"resources":"r.json",
        "gateway":{{"image":"caddy","network":"n"}},"dataFormats":{{"live-text":"{text_format}"}}}}"#
    )
}

fn installed() -> LocalServices<FakeRuntime, FakeStore> {
    let store = FakeStore {
        bundle: Some(manifest("one")),
        ..FakeStore::default()
    };
    LocalServices::new(FakeRuntime::default(), store)
}

async fn state(local: &LocalServices<FakeRuntime, FakeStore>, service: ServiceId) -> State {
    local
        .status()
        .await
        .unwrap()
        .service(service)
        .unwrap()
        .state
}

#[tokio::test]
async fn loading_starts_and_unloading_stops_only_that_module() {
    let local = installed();
    local.up().await.unwrap();
    assert_eq!(state(&local, ServiceId::Agent).await, State::NotChosen);

    local.load(Module::Agent).await.unwrap();
    assert_eq!(state(&local, ServiceId::Agent).await, State::Available);

    local.unload(Module::Agent).await.unwrap();
    assert_eq!(state(&local, ServiceId::Agent).await, State::NotChosen);
    assert_eq!(state(&local, ServiceId::Documents).await, State::Available);
}

#[tokio::test]
async fn search_loaded_later_gets_what_was_written_before() {
    let local = installed();
    local.up().await.unwrap();
    local.load(Module::Agent).await.unwrap();
    assert_eq!(*local.runtime.fills.lock().unwrap(), 0);
    local.load(Module::Search).await.unwrap();
    assert_eq!(*local.runtime.fills.lock().unwrap(), 1);
}

#[tokio::test]
async fn search_that_could_not_read_the_old_stays_loaded_and_says_so() {
    let mut local = installed();
    local.runtime.refuse_fill = true;
    let error = local.load(Module::Search).await.unwrap_err();
    assert!(matches!(error, LocalError::SearchFill(_)), "{error}");
    assert_eq!(
        state(&local, ServiceId::SearchIndexer).await,
        State::Available
    );
}

#[tokio::test]
async fn a_service_stopped_by_hand_stays_stopped_until_started() {
    let local = installed();
    local.up().await.unwrap();
    let impact = local.stop(ServiceId::LiveText).await.unwrap();
    assert_eq!(impact.modules, [Module::Notes]);

    local.up().await.unwrap();
    assert_eq!(state(&local, ServiceId::LiveText).await, State::Stopped);

    local.start(ServiceId::LiveText).await.unwrap();
    assert_eq!(state(&local, ServiceId::LiveText).await, State::Available);
}

#[tokio::test]
async fn everything_stopped_is_stopped_and_not_broken() {
    let local = installed();
    local.up().await.unwrap();
    local.down().await.unwrap();
    assert_eq!(state(&local, ServiceId::Documents).await, State::Stopped);
    local.up().await.unwrap();
    assert_eq!(state(&local, ServiceId::Documents).await, State::Available);
}

#[tokio::test]
async fn one_start_brings_everything_back_after_the_computer_restarted() {
    let local = installed();
    local.up().await.unwrap();
    // The databases stay off then; the servers start alone and give up.
    local
        .runtime
        .set(&[ServiceId::Database], Probe::Exited(255));
    local
        .runtime
        .set(&[ServiceId::LiveUpdates], Probe::Restarting);
    local.runtime.set(&[ServiceId::Documents], Probe::Unhealthy);

    local.up().await.unwrap();
    for service in [ServiceId::LiveUpdates, ServiceId::Documents] {
        assert_eq!(state(&local, service).await, State::Available, "{service}");
    }
}

#[tokio::test]
async fn unloading_leaves_a_stopped_installation_stopped() {
    let local = installed();
    local.load(Module::Mail).await.unwrap();
    local.down().await.unwrap();
    assert_eq!(local.unload(Module::Mail).await.unwrap().start, []);
    assert_eq!(state(&local, ServiceId::Documents).await, State::Stopped);
    assert!(matches!(
        local.start(ServiceId::Links).await,
        Err(LocalError::Off)
    ));
    let question = local.describe(Command::Load(Module::Search)).unwrap();
    assert!(question.contains("start every loaded module"), "{question}");
}

#[tokio::test]
async fn a_failed_start_still_stops_what_was_unloaded() {
    let mut local = installed();
    local.load(Module::Mail).await.unwrap();
    local.runtime.refuse_start_of = Some(ServiceId::Links);
    assert!(local.unload(Module::Mail).await.is_err());
    let running = local.runtime.running.lock().unwrap();
    assert_eq!(running.get("email_service"), Some(&Probe::Exited(143)));
}

#[tokio::test]
async fn new_data_format_refuses_the_start_until_accepted() {
    let mut local = installed();
    local.up().await.unwrap();
    local.store.bundle = Some(manifest("two"));

    let before = local.store.choice().unwrap();
    assert!(matches!(
        local.load(Module::Search).await,
        Err(LocalError::FormatChange(_))
    ));
    assert_eq!(local.store.choice().unwrap(), before);
    let report = local.status().await.unwrap();
    let text = report.service(ServiceId::LiveText).unwrap();
    assert_eq!(text.data_format.as_deref(), Some("one"));

    local.accept_data(ServiceId::LiveText).unwrap();
    local.load(Module::Search).await.unwrap();
}

#[tokio::test]
async fn a_failed_start_keeps_the_choice_and_shows_the_truth() {
    let mut local = installed();
    local.runtime.refuse_start_of = Some(ServiceId::Agent);
    assert!(matches!(
        local.load(Module::Agent).await,
        Err(LocalError::Runtime(_))
    ));
    assert!(local.choice().unwrap().modules().contains(&Module::Agent));
    assert_eq!(state(&local, ServiceId::Agent).await, State::NotInstalled);
    assert_eq!(state(&local, ServiceId::Documents).await, State::Available);
}

#[tokio::test]
async fn one_service_that_does_not_start_keeps_off_only_what_waits_for_it() {
    let mut local = installed();
    local.runtime.refuse_start_of = Some(ServiceId::Vault);
    let loaded = local.load(Module::Agent).await;
    assert!(matches!(loaded, Err(LocalError::Runtime(_))));
    assert_eq!(state(&local, ServiceId::Documents).await, State::Available);
    assert_eq!(
        state(&local, ServiceId::Notifications).await,
        State::Available
    );
    assert_eq!(state(&local, ServiceId::Agent).await, State::NotInstalled);
}

#[tokio::test]
async fn nothing_is_started_or_stopped_without_an_installed_set() {
    let local = LocalServices::new(FakeRuntime::default(), FakeStore::default());
    assert!(matches!(local.up().await, Err(LocalError::NotInstalled)));
    assert!(matches!(
        local.load(Module::Mail).await,
        Err(LocalError::NotInstalled)
    ));
    let report = local.status().await.unwrap();
    assert_eq!(report.version, None);
    assert_eq!(
        report.service(ServiceId::Documents).unwrap().state,
        State::NotInstalled
    );
    assert_eq!(local.store.choice().unwrap(), None);
}

#[tokio::test]
async fn a_service_of_no_loaded_module_cannot_be_started() {
    let local = installed();
    assert!(matches!(
        local.start(ServiceId::Mail).await,
        Err(LocalError::NotChosen(ServiceId::Mail))
    ));
    assert!(matches!(
        local.stop(ServiceId::Mail).await,
        Err(LocalError::NotChosen(ServiceId::Mail))
    ));
}

#[tokio::test]
async fn the_report_is_published_as_it_is_answered() {
    let local = installed();
    local.up().await.unwrap();
    let report = local.status().await.unwrap();
    assert_eq!(report.checked_at, 7);
    assert_eq!(
        local.store.published.lock().unwrap().as_ref(),
        Some(&report)
    );
}

#[tokio::test]
async fn the_question_names_what_stops_working() {
    let local = installed();
    let question = local.describe(Command::Stop(ServiceId::Database)).unwrap();
    assert!(question.contains("notes"), "{question}");
    for (service, lost) in [
        (ServiceId::Links, "previews of links"),
        (ServiceId::Accounts, "signing in"),
        (ServiceId::Cache, "signing in"),
        (ServiceId::SignInMail, "sign-in code"),
        (ServiceId::Queues, "background work"),
    ] {
        let question = local.describe(Command::Stop(service)).unwrap();
        assert!(question.contains(lost), "{question}");
    }
    local.load(Module::Calendar).await.unwrap();
    let harmless = local.describe(Command::Stop(ServiceId::Vault)).unwrap();
    assert!(harmless.contains("keeps working"), "{harmless}");
}

#[tokio::test]
async fn a_service_that_was_not_prepared_keeps_only_those_that_wait_for_it_off() {
    let mut local = installed();
    local.runtime.refuse_preparing = Some(ServiceId::SearchIndex);
    assert!(local.load(Module::Search).await.is_err());
    assert_eq!(state(&local, ServiceId::Documents).await, State::Available);
    assert_ne!(
        state(&local, ServiceId::SearchIndexer).await,
        State::Available
    );

    local.runtime.refuse_preparing = Some(ServiceId::Database);
    local.down().await.unwrap();
    assert!(local.up().await.is_err());
    assert_ne!(state(&local, ServiceId::Documents).await, State::Available);
}

#[test]
fn a_set_that_would_rewrite_data_is_not_admitted() {
    let local = installed();
    let same = Bundle::parse(&manifest("one")).unwrap();
    let recorded = DataFormats::default().started(&same, &[ServiceId::LiveText]);
    local.save_formats(&recorded).unwrap();
    assert!(local.admits(&same).is_ok());
    let newer = Bundle::parse(&manifest("two")).unwrap();
    assert!(matches!(
        local.admits(&newer),
        Err(LocalError::FormatChange(_))
    ));
}
