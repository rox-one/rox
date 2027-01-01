//! The tools of bots' machines beside those of extensions.

use std::pin::Pin;
use std::sync::Arc;

use extensions::{
    compose::dispatch::{HandlerCall, ToolDispatcher},
    inbound::agent_tools::ports::{
        ApplyOutcome, ApplyRequest, Caller, DeleteDataOutcome, DeleteDataRequest,
        ExtensionManagement, HealthQuery, HealthReport, HostToolDecision, ListQuery,
        ManagementError, PackageAgentContext, PackageDetails, PackageToolCall, PackageToolFacts,
        PackageToolRegistration, PackageToolResult, Plan, PlanRequest, ProfileInstalls, ReadQuery,
        RevokeOutcome, RevokeRequest, SafeModeOutcome, SearchQuery, SearchResult, SurfacesQuery,
        SurfacesReport, ToolDecision,
    },
};
use futures::future::join_all;
use serde_json::Value;

/// The tools of one kind of machine, without the host it runs at. Object-safe,
/// so the management service holds them erased.
#[async_trait::async_trait]
pub(crate) trait BotTools: Send + Sync + 'static {
    /// The tools of the agent in `caller`'s session; none unless it is a
    /// personal bot of theirs that may use one now.
    async fn list(&self, caller: &Caller) -> anyhow::Result<Vec<PackageToolRegistration>>;

    /// What they are listed under.
    fn package_id(&self) -> &'static str;

    /// Whether `contribution` is one of them.
    fn offers(&self, contribution: &str) -> bool;

    /// The tools, whoever asks.
    fn dispatcher(&self) -> &ToolDispatcher;
}

/// Extension management, and the host's decision about its tools, with the
/// tools of personal bots' machines beside those of extensions.
pub(crate) struct WithBotTools {
    pub(crate) extensions: Arc<dyn ExtensionManagement>,
    pub(crate) decision: Arc<dyn HostToolDecision>,
    pub(crate) machines: Vec<Arc<dyn BotTools>>,
}

impl WithBotTools {
    /// The machine `registration` is a tool of; `None` for an extension's.
    fn machine(&self, registration: &PackageToolRegistration) -> Option<&dyn BotTools> {
        let mut machines = self.machines.iter();
        registration
            .install_id
            .is_nil()
            .then(|| machines.find(|machine| machine.package_id() == registration.package_id))
            .flatten()
            .map(AsRef::as_ref)
    }
}

impl HostToolDecision for WithBotTools {
    /// A machine asks its own rules at every step, and the owner's action modes
    /// were asked before the call came here.
    fn decide<'a>(
        &'a self,
        facts: &'a PackageToolFacts,
    ) -> Pin<Box<dyn Future<Output = ToolDecision> + Send + 'a>> {
        let has = |machine: &Arc<dyn BotTools>| machine.offers(&facts.contribution_id);
        if facts.install_id.is_nil() && self.machines.iter().any(has) {
            return Box::pin(async { ToolDecision::Run });
        }
        self.decision.decide(facts)
    }
}

#[async_trait::async_trait]
impl ExtensionManagement for WithBotTools {
    async fn package_tools(
        &self,
        caller: &Caller,
    ) -> Result<Vec<PackageToolRegistration>, ManagementError> {
        let (extensions, machines) = tokio::join!(
            self.extensions.package_tools(caller),
            join_all(self.machines.iter().map(|machine| machine.list(caller))),
        );
        let mut of_machines = Vec::new();
        for listed in machines {
            match listed {
                Ok(listed) => of_machines.extend(listed),
                Err(error) => tracing::error!(?error, "a bot's machine tools were not listed"),
            }
        }
        // A failure of one leaves the other's tools.
        match extensions {
            Ok(mut tools) => {
                tools.extend(of_machines);
                Ok(tools)
            }
            Err(error) if of_machines.is_empty() => Err(error),
            Err(error) => {
                tracing::warn!(
                    code = error.code.as_str(),
                    "extension tools were not listed"
                );
                Ok(of_machines)
            }
        }
    }

    async fn validate_tool_input(
        &self,
        registration: &PackageToolRegistration,
        input: &Value,
    ) -> Result<(), ManagementError> {
        if let Some(machine) = self.machine(registration) {
            return machine.dispatcher().validate(registration, input);
        }
        self.extensions
            .validate_tool_input(registration, input)
            .await
    }

    async fn run_package_tool(
        &self,
        caller: &Caller,
        call: PackageToolCall<'_>,
    ) -> Result<PackageToolResult, ManagementError> {
        let registration = call.registration;
        let Some(machine) = self.machine(registration) else {
            return self.extensions.run_package_tool(caller, call).await;
        };
        let tools = machine.dispatcher();
        tools.validate(registration, call.input)?;
        let call = HandlerCall {
            user_id: &caller.user_id,
            profile_id: registration.profile_id,
            install_id: registration.install_id,
            session_id: caller.session_id,
            call_id: call.call_id,
            input: call.input,
        };
        tools.run(registration, call).await
    }

    async fn search(
        &self,
        caller: &Caller,
        query: SearchQuery,
    ) -> Result<SearchResult, ManagementError> {
        self.extensions.search(caller, query).await
    }

    async fn read(
        &self,
        caller: &Caller,
        query: ReadQuery,
    ) -> Result<PackageDetails, ManagementError> {
        self.extensions.read(caller, query).await
    }

    async fn list(
        &self,
        caller: &Caller,
        query: ListQuery,
    ) -> Result<ProfileInstalls, ManagementError> {
        self.extensions.list(caller, query).await
    }

    async fn health(
        &self,
        caller: &Caller,
        query: HealthQuery,
    ) -> Result<HealthReport, ManagementError> {
        self.extensions.health(caller, query).await
    }

    async fn surfaces(
        &self,
        caller: &Caller,
        query: SurfacesQuery,
    ) -> Result<SurfacesReport, ManagementError> {
        self.extensions.surfaces(caller, query).await
    }

    async fn plan(&self, caller: &Caller, request: PlanRequest) -> Result<Plan, ManagementError> {
        self.extensions.plan(caller, request).await
    }

    async fn apply(
        &self,
        caller: &Caller,
        request: ApplyRequest,
    ) -> Result<ApplyOutcome, ManagementError> {
        self.extensions.apply(caller, request).await
    }

    async fn revoke(
        &self,
        caller: &Caller,
        request: RevokeRequest,
    ) -> Result<RevokeOutcome, ManagementError> {
        self.extensions.revoke(caller, request).await
    }

    async fn delete_data(
        &self,
        caller: &Caller,
        request: DeleteDataRequest,
    ) -> Result<DeleteDataOutcome, ManagementError> {
        self.extensions.delete_data(caller, request).await
    }

    async fn package_agent_context(
        &self,
        caller: &Caller,
    ) -> Result<PackageAgentContext, ManagementError> {
        self.extensions.package_agent_context(caller).await
    }

    async fn set_safe_mode(
        &self,
        caller: &Caller,
        on: bool,
    ) -> Result<SafeModeOutcome, ManagementError> {
        self.extensions.set_safe_mode(caller, on).await
    }
}
