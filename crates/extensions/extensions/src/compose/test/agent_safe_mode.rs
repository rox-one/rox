//! Safe mode over the readers that build an agent's turn, on real Postgres.

use std::collections::BTreeMap;
use std::sync::Arc;

use rox_db_migrator::ROX_DB_MIGRATIONS;
use serde_json::json;
use sqlx::PgPool;

use super::{
    ALICE, PKG_TASKS, TestCallerRights, insert_user, pkg, plan_consent_apply_install_and_enable,
    tasks_release, uid, ver,
};
use crate::compose::agent_context::AgentContextDecl;
use crate::compose::http::HttpLifecycle;
use crate::compose::{BuiltinCatalog, BundledRelease, PackageCatalogMeta, Platform};
use crate::inbound::agent_tools::ports::{
    Caller, CallerKind, HealthQuery, PackageAgentContext, SafeModeOutcome,
};
use crate::inbound::http::ports::{Caller as HttpCaller, ExtensionLifecycle as HttpLifecyclePort};

/// A release that gives the agent a skill, an instruction and an MCP server.
fn context_manifest() -> serde_json::Value {
    json!({
        "manifestVersion": "0.2",
        "id": PKG_TASKS,
        "publisher": { "id": "rox", "name": "Rox" },
        "version": "1.0.0",
        "display": {
            "nameKey": "card_name",
            "summaryKey": "card_summary",
            "descriptionKey": "card_description"
        },
        "compatibility": {
            "rox": { "min": "2026.4.28.0", "below": "2027.1.0.0" },
            "sdk": { "min": "0.2.0", "below": "0.3.0" }
        },
        "platforms": ["web"],
        "locales": { "namespace": "extTeamTasks", "supported": ["en", "ru"] },
        "execution": { "kind": "declarative" },
        "contributions": [
            {
                "kind": "agentSkill", "id": "triage", "titleKey": "skill_title",
                "name": "Triage", "description": "Sort new tasks.", "markdown": "# Triage"
            },
            {
                "kind": "agentInstructions", "id": "style", "titleKey": "instr_title",
                "text": "Answer with task ids."
            },
            {
                "kind": "mcpServer", "id": "docs", "titleKey": "mcp_title",
                "url": "https://mcp.example.com/sse", "connection": "docs"
            }
        ],
        "permissions": [],
        "remoteMcp": [{ "connection": "docs", "readTools": ["search"] }],
        "license": "MIT",
        "source": { "kind": "original" }
    })
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn safe_mode_takes_the_context_of_every_package_from_the_agent(pool: PgPool) {
    insert_user(&pool, ALICE, 1).await;
    let catalog = BuiltinCatalog::with_metadata(
        1,
        vec![BundledRelease {
            facts: tasks_release("1.0.0", Vec::new()),
            current: true,
        }],
        BTreeMap::from([(
            pkg(PKG_TASKS),
            PackageCatalogMeta {
                agent_context: BTreeMap::from([(
                    ver("1.0.0"),
                    AgentContextDecl::of_manifest_value(&context_manifest()),
                )]),
                ..PackageCatalogMeta::default()
            },
        )]),
    );
    let platform = Arc::new(Platform::postgres(pool, catalog, TestCallerRights::all()));
    plan_consent_apply_install_and_enable(&platform, ALICE, None, PKG_TASKS).await;
    let management = platform.management();
    let agent = Caller::program(uid(ALICE), None);

    let http = HttpLifecycle::new(Arc::clone(&platform));
    let page = HttpCaller {
        user_id: uid(ALICE),
    };
    let profile: uuid::Uuid = sqlx::query_scalar("SELECT profile_id FROM extension_installs")
        .fetch_one(platform.pool())
        .await
        .unwrap();
    // What the agent's tool and the settings page say about the package.
    let reported = async || {
        let tool = management.health(&agent, HealthQuery::default()).await;
        let shown = http.diagnostics(&page, profile, None).await;
        (
            tool.unwrap().items.remove(0).activation_state,
            shown.unwrap().remove(0).activation_state,
        )
    };
    let states = |state: &str| (state.to_owned(), state.to_owned());
    assert_eq!(reported().await, states("active"));

    let before = management.package_agent_context(&agent).await.unwrap();
    assert_eq!(before.skills.len(), 1);
    assert_eq!(before.instructions.len(), 1);
    assert_eq!(before.mcp_servers.len(), 1);

    management.set_safe_mode(&agent, true).await.unwrap();
    assert_eq!(
        management.package_agent_context(&agent).await.unwrap(),
        PackageAgentContext::default()
    );
    assert_eq!(reported().await, states("safe_mode"));

    // Leaving brings back exactly what ran before.
    let person = Caller {
        user_id: uid(ALICE),
        kind: CallerKind::Person,
        session_id: None,
    };
    assert_eq!(
        management.set_safe_mode(&person, false).await.unwrap(),
        SafeModeOutcome::Off
    );
    assert_eq!(
        management.package_agent_context(&agent).await.unwrap(),
        before
    );
    assert_eq!(reported().await, states("active"));
}
