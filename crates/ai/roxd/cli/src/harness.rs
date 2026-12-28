//! The harness child process and the bridge between its stdio, the local
//! executor engine, and the gateway channel.
//!
//! Executor traffic (`ToRuntimeMessage::ExecutorRequest` ->
//! `ToServerMessage::ExecutorResponse` / `ExecutorEvent`) is dispatched
//! independently of the ACP session channel. On every dial the daemon pushes an
//! unsolicited `LeaseInventoryPush`; on disconnect every active lease continues
//! its local TTL countdown and never re-opens after expiry.

use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use crate::acp_line::Line;
use crate::acp_mux::{AcpMux, RouteAction};
use crate::adopted::AdoptedSessionManager;
use crate::clients::acp_probe::{ProbeError, ProbeSubprocess, SignInPolicy, probe_subprocess};
use crate::clients::acp_process::{AcpProcess, AgentEvent, AttachedAgent, RunningAgent};
use crate::computer::Computer;
use crate::config::Harness;
use crate::guard::RuntimeGuard;
use crate::self_knowledge::SelfKnowledge;
use crate::turns::ActiveTurns;
use agent_client_protocol::{LineDirection, RawJsonRpcMessage};
use agent_runtime_protocol_core::schema::executor::ExecutorRequest;
use roxd_core::sign_in::SignIn;
use roxd_executor::ExecutorEngine;
use tokio::sync::{Notify, oneshot};
use tokio::task::JoinSet;
use {
    agent_runtime_protocol_core::connection::ConnectionError,
    agent_runtime_protocol_core::connection::ModelProbeHandler,
    agent_runtime_protocol_core::connection::RuntimeChannel,
};
use {
    agent_runtime_protocol_core::schema::v0::AcpMessage,
    agent_runtime_protocol_core::schema::v0::ModelProbeResult,
    agent_runtime_protocol_core::schema::v0::SystemEvent,
    agent_runtime_protocol_core::schema::v0::ToRuntimeMessage,
    agent_runtime_protocol_core::schema::v0::ToServerMessage,
};

#[cfg(test)]
mod test;

const MODEL_PROBE_TIMEOUT: Duration = Duration::from_secs(10);
const LOCAL_LEASE_SWEEP_INTERVAL: Duration = Duration::from_secs(1);
/// How long an agent may take to sign in, which is usually its owner going
/// through a login in the browser.
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(180);

#[cfg(unix)]
const HANDOFF_TIMEOUT: Duration = Duration::from_secs(10);

/// Why the bridge ended.
#[derive(Debug, thiserror::Error)]
pub enum BridgeError {
    /// The service connection closed before the harness could be announced.
    #[error("the service connection closed before the harness was announced")]
    Announce(#[source] ConnectionError),
    /// The harness could not be spawned, or its ACP session ended in failure.
    #[error("the harness process ended in failure: {0}")]
    Harness(String),
}

/// Observes every ACP message crossing the harness's stdio.
pub(crate) type LineTap = Arc<dyn Fn(&Line) + Send + Sync>;

/// A request to stop relaying and hand the running agent back.
#[cfg(unix)]
pub type HandoffRequest = oneshot::Sender<Option<crate::handoff::HandedOffAgent>>;

/// How the bridge ended without failing.
#[derive(Debug)]
pub enum BridgeEnd {
    /// The service or the agent went away; the agent is stopped.
    Closed,
    /// The agent was handed off as asked and keeps running.
    #[cfg(unix)]
    HandedOff,
}

type LineObserver = Arc<dyn Fn(&str, LineDirection) + Send + Sync>;

/// Relay between the optional primary harness (spawned in ACP mode, or
/// `adopted_agent` from the previous process image), in-process adopted
/// sessions (`adopted_sessions`), the local [`ExecutorEngine`], and the
/// service until either side ends.
///
/// Tracks active turns in `turns` and hands every ACP line to `tap` when there
/// is one. `handoff` asks the bridge to stop at a line boundary and hand the
/// primary agent over instead. `agents_changed` is raised when the service
/// says the agents bound to this harness may have changed. `guard` checks
/// every frame from the service before it is delivered.
#[expect(clippy::too_many_arguments, reason = "the bridge's whole input")]
pub(crate) async fn bridge(
    harness: Option<&Harness>,
    harness_id: &str,
    runtime_connection_id: &str,
    cwd: &Path,
    guard: &RuntimeGuard,
    channel: RuntimeChannel,
    tap: Option<LineTap>,
    turns: &ActiveTurns,
    adopted_agent: Option<RunningAgent>,
    handoff: &mut Handoffs,
    computer: Option<Arc<Computer>>,
    agents_changed: &Notify,
    executor: Arc<Mutex<ExecutorEngine>>,
    adopted_sessions: Arc<AdoptedSessionManager>,
) -> Result<BridgeEnd, BridgeError> {
    let probes = harness.map(|harness| HarnessModelProbes {
        process: probe_process(harness, cwd),
        signing_in: Arc::default(),
    });

    let RuntimeChannel {
        tx: to_service,
        rx: mut from_service,
    } = channel;
    let mut to_service = Some(to_service);

    // Contract §17.1: push unsolicited LeaseInventory immediately after every dial.
    // Closed/expired leases are swept and NEVER reopened on reconnect.
    {
        let mut engine = executor.lock().expect("executor lock poisoned");
        let events = engine.on_reconnect(harness_id, runtime_connection_id);
        let sender = to_service.as_ref().expect("just set");
        for event in events {
            sender
                .send(ToServerMessage::ExecutorEvent(Box::new(event)))
                .map_err(|_| BridgeError::Announce(ConnectionError::Closed))?;
        }
    }

    to_service
        .as_ref()
        .expect("just set")
        .send(ToServerMessage::Event {
            event: SystemEvent::AcpReady,
        })
        .map_err(|_| BridgeError::Announce(ConnectionError::Closed))?;

    let line_turns = turns.clone();
    let debug: LineObserver = Arc::new(move |line: &str, direction: LineDirection| {
        tracing::trace!(?direction, bytes = line.len() as i64, "acp line");
        let line = Line::read(line, direction);
        line_turns.observe(&line);
        if let Some(tap) = &tap {
            tap(&line);
        }
    });

    let started = match (harness, adopted_agent) {
        (_, Some(agent)) => Ok(Some(agent)),
        (Some(harness), None) => agent_process(harness, cwd).start().map(Some),
        (None, None) => Ok(None),
    };
    let outcome = match started {
        Ok(agent) => {
            let attached = agent.map(|agent| agent.attach(Arc::clone(&debug)));
            let mux = AcpMux::new(adopted_sessions, attached.is_some());
            relay(
                attached,
                mux,
                guard,
                &mut to_service,
                &mut from_service,
                probes.as_ref(),
                turns,
                handoff,
                computer.as_ref(),
                agents_changed,
                &executor,
                &debug,
            )
            .await
        }
        Err(error) => Err(BridgeError::Harness(error.to_string())),
    };
    turns.clear();

    // Mark link disconnected and run an immediate local TTL sweep so expired
    // leases self-close without needing host contact (Scenario 04).
    {
        let mut engine = executor.lock().expect("executor lock poisoned");
        let _ = engine.on_disconnect();
    }

    if let Some(to_service) = to_service
        && to_service
            .send(ToServerMessage::Event {
                event: SystemEvent::Disconnected,
            })
            .is_err()
    {
        tracing::debug!("could not announce disconnect");
    }
    match outcome {
        Ok(Relayed::Closed) => Ok(BridgeEnd::Closed),
        #[cfg(unix)]
        Ok(Relayed::HandedOff(())) => Ok(BridgeEnd::HandedOff),
        Err(error) => Err(error),
    }
}

/// Where handoff requests reach the bridge.
pub struct Handoffs {
    #[cfg(unix)]
    pub(crate) requests: tokio::sync::mpsc::Receiver<HandoffRequest>,
}

impl Handoffs {
    pub fn channel() -> (Self, HandoffSender) {
        #[cfg(unix)]
        {
            let (sender, requests) = tokio::sync::mpsc::channel(1);
            (Self { requests }, HandoffSender { sender })
        }
        #[cfg(not(unix))]
        {
            (Self {}, HandoffSender {})
        }
    }

    #[cfg(unix)]
    pub(crate) async fn next(&mut self) -> HandoffRequest {
        match self.requests.recv().await {
            Some(request) => request,
            None => std::future::pending().await,
        }
    }

    #[cfg(not(unix))]
    pub(crate) async fn next(&mut self) -> std::convert::Infallible {
        std::future::pending().await
    }
}

/// Asks the bridge (through the runtime) for its agent.
#[derive(Clone)]
pub struct HandoffSender {
    #[cfg(unix)]
    pub(crate) sender: tokio::sync::mpsc::Sender<HandoffRequest>,
}

enum Relayed {
    Closed,
    #[cfg(unix)]
    HandedOff(()),
}

async fn next_primary_event(primary: &mut Option<AttachedAgent>) -> AgentEvent {
    match primary.as_mut() {
        Some(agent) => agent.next_event().await,
        None => std::future::pending().await,
    }
}

#[expect(clippy::too_many_arguments, reason = "the relay's whole input")]
async fn relay(
    mut primary: Option<AttachedAgent>,
    mut mux: AcpMux,
    guard: &RuntimeGuard,
    to_service_slot: &mut Option<tokio::sync::mpsc::UnboundedSender<ToServerMessage>>,
    from_service: &mut tokio::sync::mpsc::UnboundedReceiver<ToRuntimeMessage>,
    probes: Option<&HarnessModelProbes>,
    turns: &ActiveTurns,
    handoff: &mut Handoffs,
    computer: Option<&Arc<Computer>>,
    agents_changed: &Notify,
    executor: &Arc<Mutex<ExecutorEngine>>,
    observer: &LineObserver,
) -> Result<Relayed, BridgeError> {
    let to_service = to_service_slot
        .clone()
        .expect("the bridge holds the sender");
    let mut probe_tasks = JoinSet::new();
    let (executor_requests, queued_requests) = tokio::sync::mpsc::unbounded_channel();
    let mut executor_tasks = JoinSet::new();
    executor_tasks.spawn(serve_executor(
        Arc::clone(executor),
        queued_requests,
        to_service.clone(),
    ));
    let mut self_knowledge = SelfKnowledge::default();
    let mut sign_in = SignIn::default();
    let mut signing_in_since: Option<tokio::time::Instant> = None;
    let mut lease_sweep = tokio::time::interval(LOCAL_LEASE_SWEEP_INTERVAL);
    lease_sweep.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);

    loop {
        tokio::select! {
            _ = lease_sweep.tick() => {
                if signing_in_since.is_some_and(|since| since.elapsed() >= SIGN_IN_TIMEOUT) {
                    signing_in_since = None;
                    tracing::warn!("the agent did not finish signing in");
                    for refusal in sign_in.give_up() {
                        if deliver(refusal, &mut mux, &to_service, &mut self_knowledge).is_err() {
                            return Ok(Relayed::Closed);
                        }
                    }
                }
                // A running request holds the engine and sweeps before it
                // starts; waiting for it here would stall the agent's traffic.
                let expired = match executor.try_lock() {
                    Ok(mut engine) => engine.sweep_expired_and_cleanup(),
                    Err(_) => continue,
                };
                for evt in expired {
                    if to_service
                        .send(ToServerMessage::ExecutorEvent(Box::new(evt)))
                        .is_err()
                    {
                        return Ok(Relayed::Closed);
                    }
                }
            }
            event = next_primary_event(&mut primary), if primary.is_some() => match event {
              AgentEvent::Line(line) => {
                let Some(line) = line else {
                    let mut agent = primary.take().expect("primary is Some");
                    // The agent closed its output; report how it ended.
                    let status = tokio::time::timeout(
                        crate::clients::acp_process::SHUTDOWN_GRACE_PERIOD,
                        agent.exited(),
                    )
                    .await;
                    return match status {
                        Ok(Ok(status)) => agent.finish(status).await.map(|()| Relayed::Closed),
                        _ => Ok(Relayed::Closed),
                    }
                    .map_err(|error| BridgeError::Harness(error.to_string()));
                };
                let Ok(answers) = forward_primary_line(
                    &line,
                    &mut mux,
                    &to_service,
                    &mut self_knowledge,
                    &mut sign_in,
                ) else {
                    return Ok(Relayed::Closed);
                };
                for line in answers.iter().filter_map(encode) {
                    if let Some(agent) = primary.as_mut()
                        && agent.send_line(line).is_err()
                    {
                        return Ok(Relayed::Closed);
                    }
                }
                signing_in_since = sign_in
                    .is_waiting()
                    .then(|| signing_in_since.unwrap_or_else(tokio::time::Instant::now));
              }
              AgentEvent::Exited(status) => {
                let mut agent = primary.take().expect("primary is Some");
                // Lines the agent wrote before exiting are still relayed.
                let flushed = tokio::time::timeout(
                    crate::clients::acp_process::SHUTDOWN_GRACE_PERIOD,
                    async {
                        while let Some(line) = agent.next_line().await {
                            let _ = forward_primary_line(
                                &line,
                                &mut mux,
                                &to_service,
                                &mut self_knowledge,
                                &mut sign_in,
                            );
                        }
                    },
                )
                .await;
                if flushed.is_err() {
                    tracing::debug!("agent output stayed open after it exited");
                }
                let status = status.map_err(|error| BridgeError::Harness(error.to_string()))?;
                return agent
                    .finish(status)
                    .await
                    .map(|()| Relayed::Closed)
                    .map_err(|error| BridgeError::Harness(error.to_string()));
              }
            },
            outbound = mux.next_outbound() => {
                let Some(frame) = outbound else {
                    return Ok(Relayed::Closed);
                };
                observe_frame(observer, &frame, LineDirection::Stdout);
                if to_service
                    .send(ToServerMessage::Acp(AcpMessage(frame)))
                    .is_err()
                {
                    return Ok(Relayed::Closed);
                }
            }
            message = from_service.recv() => {
                match message {
                    Some(ToRuntimeMessage::Acp(AcpMessage(frame))) => {
                        let frame = match guard.check(frame) {
                            Ok(frame) => frame,
                            Err(refusal) => {
                                observe_frame(observer, &refusal, LineDirection::Stdout);
                                if to_service.send(ToServerMessage::Acp(AcpMessage(*refusal))).is_err() {
                                    return Ok(Relayed::Closed);
                                }
                                continue;
                            }
                        };
                        let raw_for_adopted = encode(&frame);
                        match mux.route_from_service(frame) {
                            RouteAction::ForwardToPrimary(frame) => {
                                if let Some(agent) = primary.as_mut() {
                                    let frame = teach(&mut self_knowledge, frame, computer)?;
                                    sign_in.outbound(&frame);
                                    if let Some(line) = encode(&frame)
                                        && agent.send_line(line).is_err()
                                    {
                                        return Ok(Relayed::Closed);
                                    }
                                }
                            }
                            RouteAction::Handled => {
                                if let Some(line) = raw_for_adopted {
                                    observer(&line, LineDirection::Stdin);
                                }
                            }
                        }
                    }
                    Some(ToRuntimeMessage::ModelProbeRequest) => {
                        let to_service = to_service.clone();
                        match probes.cloned() {
                            Some(probes) => {
                                probe_tasks.spawn(async move { probes.answer(&to_service).await });
                            }
                            None => {
                                let _ = to_service.send(ToServerMessage::ModelProbeResponse {
                                    result: ModelProbeResult::Available {
                                        config_options: Vec::new(),
                                    },
                                });
                            }
                        }
                    }
                    Some(ToRuntimeMessage::AgentsChanged) => agents_changed.notify_one(),
                    Some(ToRuntimeMessage::ExecutorRequest(request)) => {
                        if executor_requests.send(*request).is_err() {
                            return Ok(Relayed::Closed);
                        }
                    }
                    Some(other) => tracing::debug!(message = ?other, "ignoring an unknown runtime message"),
                    None => return Ok(Relayed::Closed),
                }
            }
            Some(_) = probe_tasks.join_next(), if !probe_tasks.is_empty() => {}
            request = handoff.next() => {
                #[cfg(unix)]
                {
                    probe_tasks.shutdown().await;
                    mux.shutdown_tasks().await;
                    // It holds a sender too, and the socket closes only once
                    // every sender is gone.
                    executor_tasks.shutdown().await;
                    to_service_slot.take();
                    let handed = match primary.take() {
                        Some(agent) => {
                            hand_off(
                                agent,
                                &mut mux,
                                guard,
                                to_service,
                                from_service,
                                turns,
                                &mut self_knowledge,
                                &mut sign_in,
                                computer,
                            )
                            .await
                        }
                        None => {
                            let _ = to_service.send(ToServerMessage::Event {
                                event: SystemEvent::Disconnected,
                            });
                            drop(to_service);
                            let drained = tokio::time::timeout(HANDOFF_TIMEOUT, async {
                                while from_service.recv().await.is_some() {}
                            })
                            .await;
                            if drained.is_err() {
                                tracing::warn!(
                                    "the service socket did not close in time during remote-control-only handoff"
                                );
                            }
                            None
                        }
                    };
                    let _ = request.send(handed);
                    return Ok(Relayed::HandedOff(()));
                }
                #[cfg(not(unix))]
                match request {}
            }
        }
    }
}

/// Answer executor requests one at a time, in the order they arrived. Git and
/// file work blocks, so it runs off the relay's loop: a slow checkout must not
/// hold up the agent's own messages.
async fn serve_executor(
    executor: Arc<Mutex<ExecutorEngine>>,
    mut requests: tokio::sync::mpsc::UnboundedReceiver<ExecutorRequest>,
    to_service: tokio::sync::mpsc::UnboundedSender<ToServerMessage>,
) {
    while let Some(request) = requests.recv().await {
        let engine = Arc::clone(&executor);
        let span = tracing::info_span!(
            "roxd.executor.request",
            request_id = %request.request_id,
            lease_id = %request.channel.lease_id,
        );
        let handled = tokio::task::spawn_blocking(move || {
            let _entered = span.entered();
            engine
                .lock()
                .expect("executor lock poisoned")
                .handle_request(request)
        })
        .await;
        let (response, events) = match handled {
            Ok(handled) => handled,
            Err(error) => {
                tracing::error!(error = ?error, "an executor request did not finish");
                return;
            }
        };
        for event in events {
            let _ = to_service.send(ToServerMessage::ExecutorEvent(Box::new(event)));
        }
        if to_service
            .send(ToServerMessage::ExecutorResponse(Box::new(response)))
            .is_err()
        {
            return;
        }
    }
}

#[cfg(unix)]
#[expect(clippy::too_many_arguments, reason = "the handoff's whole input")]
async fn hand_off(
    mut agent: AttachedAgent,
    mux: &mut AcpMux,
    guard: &RuntimeGuard,
    to_service: tokio::sync::mpsc::UnboundedSender<ToServerMessage>,
    from_service: &mut tokio::sync::mpsc::UnboundedReceiver<ToRuntimeMessage>,
    turns: &ActiveTurns,
    self_knowledge: &mut SelfKnowledge,
    sign_in: &mut SignIn,
    computer: Option<&Arc<Computer>>,
) -> Option<crate::handoff::HandedOffAgent> {
    let span = tracing::info_span!("roxd.update.handoff");
    let _entered = span.enter();
    agent.stop_reading();
    while let Some(line) = agent.next_line().await {
        let _ = forward_primary_line(&line, mux, &to_service, self_knowledge, sign_in);
    }
    // The next process image does not know what the sign-in holds.
    for refusal in sign_in.give_up() {
        let _ = deliver(refusal, mux, &to_service, self_knowledge);
    }
    let _ = to_service.send(ToServerMessage::Event {
        event: SystemEvent::Disconnected,
    });
    drop(to_service);
    let drained = tokio::time::timeout(HANDOFF_TIMEOUT, async {
        while let Some(message) = from_service.recv().await {
            // The socket is closing, so a refused request goes unanswered:
            // the service asks again of the next process image.
            if let ToRuntimeMessage::Acp(AcpMessage(frame)) = message
                && let Ok(frame) = guard.check(frame)
                && let RouteAction::ForwardToPrimary(frame) = mux.route_from_service(frame)
                && let Ok(frame) = teach(self_knowledge, frame, computer)
                && let Some(line) = encode(&frame)
            {
                let _ = agent.send_line(line);
            }
        }
    })
    .await;
    if drained.is_err() {
        tracing::warn!("the service socket did not close in time; handing off anyway");
    }
    let active_prompts = turns.snapshot();
    match agent.detach(HANDOFF_TIMEOUT).await {
        Ok(running) => match running.hand_off(active_prompts) {
            Ok(handed) => Some(handed),
            Err(error) => {
                tracing::warn!(error = ?error, "could not hand the agent off");
                None
            }
        },
        Err(error) => {
            tracing::warn!(error = ?error, "could not detach the agent");
            None
        }
    }
}

/// Relay one primary agent line, letting `sign_in` answer a refusal that asks
/// for a login. Returns the frames to send back to the agent.
fn forward_primary_line(
    line: &str,
    mux: &mut AcpMux,
    to_service: &tokio::sync::mpsc::UnboundedSender<ToServerMessage>,
    self_knowledge: &mut SelfKnowledge,
    sign_in: &mut SignIn,
) -> Result<Vec<RawJsonRpcMessage>, ()> {
    match serde_json::from_str::<RawJsonRpcMessage>(line) {
        Ok(frame) => {
            let step = sign_in.inbound(frame);
            for frame in step.to_service {
                deliver(frame, mux, to_service, self_knowledge)?;
            }
            Ok(step.to_agent)
        }
        Err(error) => {
            tracing::warn!(error = %error, "dropping an agent line that is not a JSON-RPC message");
            Ok(Vec::new())
        }
    }
}

/// Send one agent frame to the service, letting `self_knowledge` learn which
/// session a `session/new` answer created, running adapter policy rewriters,
/// and letting `mux` intercept `initialize` / `session/list` responses.
fn deliver(
    mut frame: RawJsonRpcMessage,
    mux: &mut AcpMux,
    to_service: &tokio::sync::mpsc::UnboundedSender<ToServerMessage>,
    self_knowledge: &mut SelfKnowledge,
) -> Result<(), ()> {
    self_knowledge.inbound(&frame);
    if let Ok(mut message) = serde_json::to_value(&frame)
        && let Some(denial) = roxd_core::policy::rewrite_acp_error(&mut message)
    {
        // Only typed modes: the raw error names a local host policy path.
        tracing::warn!(
            requested = denial.requested_mode,
            restriction = denial.restriction_kind,
            "host sandbox policy refused the session's mode"
        );
        match serde_json::from_value(message) {
            Ok(explained) => frame = explained,
            Err(error) => {
                tracing::warn!(error = %error, "could not rewrite a sandbox refusal");
            }
        }
    }
    let Some(frame) = mux.intercept_primary_frame(frame) else {
        return Ok(());
    };
    to_service
        .send(ToServerMessage::Acp(AcpMessage(frame)))
        .map_err(|_| ())
}

fn observe_frame(observer: &LineObserver, frame: &RawJsonRpcMessage, direction: LineDirection) {
    if let Some(line) = encode(frame) {
        observer(&line, direction);
    }
}

fn encode(frame: &RawJsonRpcMessage) -> Option<String> {
    serde_json::to_string(frame)
        .inspect_err(|error| tracing::warn!(error = %error, "could not encode an ACP message"))
        .ok()
}

fn teach(
    self_knowledge: &mut SelfKnowledge,
    mut message: RawJsonRpcMessage,
    computer: Option<&Arc<Computer>>,
) -> Result<RawJsonRpcMessage, BridgeError> {
    self_knowledge.outbound(&mut message);
    let Some(computer) = computer else {
        return Ok(message);
    };
    let Ok(mut value) = serde_json::to_value(&message) else {
        return Ok(message);
    };
    computer
        .prepare_session(&mut value)
        .map_err(|error| BridgeError::Harness(format!("{error}")))?;
    serde_json::from_value(value).map_err(|error| BridgeError::Harness(error.to_string()))
}

/// The harness's ACP agent, launched in `cwd`.
pub(crate) fn agent_process(harness: &Harness, cwd: &Path) -> AcpProcess {
    AcpProcess::new(&harness.command, harness.args.clone(), cwd).envs(harness.env.clone())
}

fn probe_process(harness: &Harness, cwd: &Path) -> ProbeSubprocess {
    ProbeSubprocess {
        command: harness.command.clone().into(),
        args: harness.args.clone(),
        cwd: cwd.to_owned(),
        env: harness.env.clone(),
    }
}

#[derive(Clone)]
struct HarnessModelProbes {
    process: ProbeSubprocess,
    /// Held while a probe signs the agent in, so repeated probes do not open
    /// a login each.
    signing_in: Arc<tokio::sync::Mutex<()>>,
}

type ProbedOptions = Vec<agent_client_protocol::schema::v1::SessionConfigOption>;

impl ModelProbeHandler for HarnessModelProbes {
    async fn probe(&self) -> Result<ProbedOptions, String> {
        probe_subprocess(&self.process, MODEL_PROBE_TIMEOUT, SignInPolicy::Report)
            .await
            .map_err(safe_probe_error)
    }
}

impl HarnessModelProbes {
    /// Answer one probe within [`MODEL_PROBE_TIMEOUT`]. An agent that asks for
    /// a login is signed in; when that takes its owner longer, the probe is
    /// answered with an error and the login goes on, for a later probe to
    /// find done.
    async fn answer(&self, to_service: &tokio::sync::mpsc::UnboundedSender<ToServerMessage>) {
        let respond = |result: Result<ProbedOptions, ProbeError>| {
            let result = match result {
                Ok(config_options) => ModelProbeResult::Available { config_options },
                Err(error) => ModelProbeResult::Error {
                    message: safe_probe_error(error),
                },
            };
            let _ = to_service.send(ToServerMessage::ModelProbeResponse { result });
        };
        let answer_by = tokio::time::Instant::now() + MODEL_PROBE_TIMEOUT;
        if self.signing_in.try_lock().is_err() {
            return respond(Err(ProbeError::SignInRequired));
        }
        match probe_subprocess(&self.process, MODEL_PROBE_TIMEOUT, SignInPolicy::Report).await {
            Err(ProbeError::SignInRequired) => {}
            result => return respond(result),
        }
        let Ok(_signing_in) = self.signing_in.try_lock() else {
            return respond(Err(ProbeError::SignInRequired));
        };
        let mut signed_in = std::pin::pin!(probe_subprocess(
            &self.process,
            SIGN_IN_TIMEOUT,
            SignInPolicy::Run
        ));
        match tokio::time::timeout_at(answer_by, &mut signed_in).await {
            Ok(result) => respond(result),
            Err(_) => {
                respond(Err(ProbeError::SignInRequired));
                if let Err(error) = signed_in.await {
                    tracing::warn!(error = %safe_probe_error(error), "the agent was not signed in");
                }
            }
        }
    }
}

fn safe_probe_error(error: ProbeError) -> String {
    match error {
        ProbeError::Timeout(_) => "the ACP model probe timed out".to_owned(),
        ProbeError::SignInRequired => {
            "the ACP agent is waiting for its owner to sign in on its computer".to_owned()
        }
        ProbeError::Protocol(_) => "the ACP model probe protocol failed".to_owned(),
        ProbeError::Process(_) => "the ACP model probe process failed".to_owned(),
    }
}
