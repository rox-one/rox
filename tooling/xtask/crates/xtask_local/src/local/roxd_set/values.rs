//! What becomes of the local stack's variables in a set for people.
//!
//! The local stack runs with generated and fixture keys. A set has none of
//! them: it names a secret each installation makes for itself, a key the person
//! may add, or an honest "not set". A variable that looks like a secret and is
//! in none of these tables fails the build, so a new one cannot slip through
//! with a published value.

use std::collections::{BTreeMap, BTreeSet};

use anyhow::{Result, bail};
use local_services_core::gateway::FLAGS_ORIGIN;
use local_services_core::secrets::{
    AUTHORITY_VARIABLE, SecretKind, Secrets, certificate_key_variable, certificate_variable,
};

use crate::local::internal_rpc::{CA_BUNDLE_VAR, CERTIFICATE_VAR, PRIVATE_KEY_VAR, RpcService};

#[cfg(test)]
mod test;

/// What a loader gets for a connection that does not exist.
pub const NOT_SET: &str = "not-set";
/// Stands in [`SETTINGS`] for the app's address on the computer.
const ORIGIN: &str = "{origin}";

/// A secret of the installation and the variables that hold it.
struct Secret {
    name: &'static str,
    kind: SecretKind,
    /// For a pair, the private half and then the public one.
    variables: &'static [&'static str],
}

const DATABASE_PASSWORD: &str = "ROXD_DATABASE_PASSWORD";
const STORAGE_KEY: &str = "ROXD_STORAGE_KEY";
const PIPEDREAM_WEBHOOK: &str = "ROXD_PIPEDREAM_WEBHOOK";
const INTERNAL_KEY: &str = "ROXD_INTERNAL_KEY";
const JWT_KEY: &str = "ROXD_JWT_KEY";
const IDENTITY_API_KEY: &str = "ROXD_IDENTITY_API_KEY";
const IDENTITY_CLIENT: &str = "ROXD_IDENTITY_CLIENT";
const IDENTITY_ADMIN: &str = "ROXD_IDENTITY_ADMIN";

const SECRETS: &[Secret] = &[
    // The key the services present to each other.
    secret(
        INTERNAL_KEY,
        &[
            "INTERNAL_API_KEY",
            "INTERNAL_API_SECRET_KEY",
            "INTERNAL_AUTH_KEY",
            "SERVICE_INTERNAL_AUTH_KEY",
            "AUTHENTICATION_SERVICE_SECRET_KEY",
            "DOCUMENT_STORAGE_SERVICE_AUTH_KEY",
            "SYNC_SERVICE_AUTH_KEY",
            "DSS_INTERNAL_AUTH_KEY",
        ],
    ),
    secret(
        "ROXD_DOCUMENT_PERMISSION_KEY",
        &["DOCUMENT_PERMISSION_JWT", "DOCUMENT_PERMISSIONS_SECRET"],
    ),
    secret(JWT_KEY, &["JWT_SECRET_KEY"]),
    secret(
        IDENTITY_API_KEY,
        &["FUSIONAUTH_API_KEY", "FUSIONAUTH_API_KEY_SECRET_KEY"],
    ),
    secret(IDENTITY_CLIENT, &["FUSIONAUTH_CLIENT_SECRET_KEY"]),
    // Only in the sign-in service's own setup.
    secret(IDENTITY_ADMIN, &[]),
    secret(
        DATABASE_PASSWORD,
        &[
            "POSTGRES_PASSWORD",
            "PGPASSWORD",
            "DATABASE_ROOT_PASSWORD",
            "DATABASE_PASSWORD",
        ],
    ),
    // The storage container reads it as AWS_SECRET_ACCESS_KEY.
    secret(
        STORAGE_KEY,
        &["S3_SECRET_KEY", "LOCAL_S3_SECRET_ACCESS_KEY"],
    ),
    secret("ROXD_ACCOUNT_LINK_KEY", &["ACCOUNT_LINK_STATE_SECRET"]),
    secret(
        "ROXD_GITHUB_INSTALLATION_KEY",
        &["GITHUB_INSTALLATION_STATE_SECRET"],
    ),
    secret("ROXD_URL_SIGNING_KEY", &["URL_SIGNING_HMAC"]),
    secret("ROXD_INTERNAL_CALL_KEY", &["INTERNAL_CALL_SECRET"]),
    secret("ROXD_TEAMMATES_OPERATOR_KEY", &["TEAMMATES_OPERATOR_KEY"]),
    // Incoming webhooks: nobody knows these, so nobody can forge one.
    secret("ROXD_STRIPE_WEBHOOK", &["STRIPE_WEBHOOK_SECRET_KEY"]),
    secret("ROXD_GITHUB_WEBHOOK", &["GITHUB_WEBHOOK_SECRET_KEY"]),
    secret("ROXD_CAL_WEBHOOK", &["CAL_WEBHOOK_SECRET_KEY"]),
    secret("ROXD_DEADSIMPLE_WEBHOOK", &["DEADSIMPLE_WEBHOOK_SECRET"]),
    secret(PIPEDREAM_WEBHOOK, &["PIPEDREAM_WEBHOOK_SECRET"]),
    Secret {
        name: "ROXD_MCP_CREDENTIALS_KEY",
        kind: SecretKind::Base64,
        variables: &["MCP_CREDENTIALS_KEY_SECRET_NAME"],
    },
    Secret {
        name: "ROXD_API_TOKEN",
        kind: SecretKind::RsaPair,
        variables: &[
            "ROX_API_TOKEN_PRIVATE_SECRET_KEY",
            "ROX_API_TOKEN_PUBLIC_KEY",
        ],
    },
    // Links to files: the services sign them, the storage gate checks them.
    Secret {
        name: "ROXD_FILE_LINK_KEY",
        kind: SecretKind::RsaPkcs1,
        variables: &[
            "DOCUMENT_STORAGE_SERVICE_CLOUDFRONT_SIGNER_PRIVATE_KEY",
            "EMAIL_SERVICE_CLOUDFRONT_SIGNER_PRIVATE_KEY",
            "SIGNER_KEY_1",
        ],
    },
    Secret {
        name: "ROXD_PREVIEW_HOST_KEY",
        kind: SecretKind::SshHost,
        variables: &["PREVIEW_SSH_HOST_KEY"],
    },
];

const fn secret(name: &'static str, variables: &'static [&'static str]) -> Secret {
    Secret {
        name,
        kind: SecretKind::Hex,
        variables,
    }
}

/// Connections a person may bring their own key for, as `ROXD_OWN_<NAME>`.
const OWN: &[&str] = &[
    "ANTHROPIC_API_KEY",
    "CEREBRAS_API_KEY",
    "COHERE_API_KEY",
    "DAYTONA_API_KEY",
    "FIREWORK_API_KEY",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
    "GOOGLE_CLIENT_ID",
    "GOOGLE_CLIENT_SECRET_KEY",
    "GOOGLE_GEMINI_FRONTIER_API_KEY",
    "GOOGLE_GENERATIVE_AI_API_KEY",
    "GROQ_API_KEY",
    "OPENAI_API_KEY",
];

/// Connections of the hosted product. The loaders want a value; nothing local
/// uses it.
const HOSTED_ONLY: &[&str] = &[
    "CALL_RECORDING_S3_SECRET",
    "CAPSOLVER_API_KEY",
    "DEADSIMPLE_API_KEY",
    "GITHUB_SYNC_APP_CLIENT_ID",
    "GITHUB_SYNC_APP_CLIENT_SECRET",
    "GITHUB_SYNC_APP_PEM_SECRET_KEY",
    "LIVEKIT_API_KEY",
    "LIVEKIT_API_SECRET",
    "META_ACCESS_TOKEN",
    "META_PIXEL_ID",
    "OPENAI_DOMAIN_VERIFICATION_TOKEN",
    "PIPEDREAM_CLIENT_ID",
    "PIPEDREAM_CLIENT_SECRET",
    "POSTHOG_API_KEY",
    "POSTHOG_FEATURE_FLAGS_SECURE_API_KEY",
];

/// Names that look like secrets and are not.
const PUBLIC: &[&str] = &[
    // This very value tells the account service that there is no Stripe. With
    // any other one it asks Stripe about each new person, and nobody can join.
    "STRIPE_SECRET_KEY",
    // The stand-in for AWS takes any key.
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "CALL_RECORDING_S3_ACCESS_KEY",
    // The user names of the storage, not its key.
    "LOCAL_S3_ACCESS_KEY_ID",
    "S3_ACCESS_KEY",
    // Empty means that nothing is signed or sent.
    "MACROD_TELEMETRY_SIGNING_KEY",
    "MACROD_TELEMETRY_SIGNING_KEY_ID",
    "ALLOW_EMPTY_PASSWORD",
    "CAL_EVENT_TYPE_CONTENT_NAMES_KEY",
    "DOCUMENT_STORAGE_SERVICE_CLOUDFRONT_SIGNER_PRIVATE_KEY_SECRET_NAME",
    "DOCUMENT_STORAGE_SERVICE_CLOUDFRONT_SIGNER_PUBLIC_KEY_ID",
    "EMAIL_SERVICE_CLOUDFRONT_SIGNER_PUBLIC_KEY_ID",
    // The search container has no users.
    "OPENSEARCH_PASSWORD",
    "PASSWORDS_JWT_ISSUER",
    "ROX_API_TOKEN_EXPIRY_SECONDS",
    "ROX_API_TOKEN_ISSUER",
];

/// Settings that differ on a person's computer.
const SETTINGS: &[(&str, &str)] = &[
    ("BASE_URL", "{origin}/auth"),
    ("PUBLIC_URL", "{origin}/local-storage"),
    (
        "FUSIONAUTH_OAUTH_REDIRECT_URI",
        "{origin}/auth/oauth/redirect",
    ),
    ("FUSIONAUTH_PUBLIC_URL", "http://fusionauth:9011"),
    (
        "EXTERNAL_EGRESS_BASE_URL",
        "http://agent-harness-service:8102",
    ),
    // The features come with the set, and no address outside is asked.
    ("FEATURE_FLAGS_SOURCE", "flagpig"),
    ("OVERRIDE_FLAG_PIG_URL", FLAGS_ORIGIN),
    ("FEATURE_FLAGS_REFRESH_SECS", "60"),
    // Where usage would be reported: the gateway answers that there is nothing.
    ("OVERRIDE_POSTHOG_URL", FLAGS_ORIGIN),
    ("POSTHOG_HOST", FLAGS_ORIGIN),
    ("LIVEKIT_SERVER_URL", "http://localhost:7880"),
    // The Docker socket is the whole computer: agents' sandboxes do not get it.
    ("DEV_DANGEROUS_LOCAL_CONTAINERS", "false"),
    (
        "PIPEDREAM_WEBHOOK_URI",
        "http://localhost:8080/pipedream/mcp/webhook?secret=${ROXD_PIPEDREAM_WEBHOOK:?}",
    ),
    (
        "KAFKA_ADVERTISED_LISTENERS",
        "PLAINTEXT://kafka:29092,PLAINTEXT_HOST://localhost:9092",
    ),
];

/// Variables the servers of a set need and the local stack has only while it
/// runs, or from an owner's file. The tables above give their values.
pub const ADDED: &[&str] = &[
    "FEATURE_FLAGS_REFRESH_SECS",
    "FEATURE_FLAGS_SOURCE",
    "GROQ_API_KEY",
    "OVERRIDE_FLAG_PIG_URL",
    "OVERRIDE_POSTHOG_URL",
    "PREVIEW_SSH_HOST_KEY",
];

/// Variables of the developer's own stack, and values of an owner's file that a
/// set does not take.
const DROPPED: &[&str] = &[
    "BOT_BROWSER_CLOUDFLARE_ACCOUNT_ID",
    "BOT_BROWSER_CLOUDFLARE_API_TOKEN",
    "BOT_COMPUTER_E2B_API_KEY",
    "COMPOSE_PROJECT_NAME",
    "GROQ_API_BASE",
    "LIVEKIT_TRANSCRIPTION_AGENT_NAME",
    "LIVEKIT_URL",
    "LOCAL_CONTAINER_IMAGE",
    "LOCAL_CONTAINER_NETWORK",
    "ROX_LOCAL_CONNECTOR",
    "ROX_LOCAL_CONNECTOR_FORWARD",
    "ROX_LOCAL_CONNECTOR_SECRETS",
];

/// Parts of a name that mean its value may be a secret.
const SECRET_WORDS: &[&str] = &[
    "SECRET",
    "KEY",
    "PASSWORD",
    "TOKEN",
    "HMAC",
    "JWT",
    "CREDENTIAL",
    "PEM",
    "CERTIFICATE",
];

/// The way a Compose file asks for a value it cannot do without.
fn required(variable: &str) -> String {
    format!("${{{variable}:?}}")
}

/// Turns the local stack's variables into those of a set.
pub struct Values {
    /// The addresses the local stack is opened at.
    local_origins: Vec<String>,
    /// The app's address on the computer.
    origin: String,
    by_variable: BTreeMap<&'static str, String>,
    secrets: Secrets,
}

impl Values {
    /// Values for an app opened at `origin`, from a stack opened at
    /// `local_origins`.
    pub fn new(local_origins: Vec<String>, origin: String) -> Self {
        let mut by_variable = BTreeMap::new();
        for secret in SECRETS {
            let names = secret.kind.variables(secret.name);
            let last = names.last().cloned().unwrap_or_default();
            let names = names.into_iter().chain(std::iter::repeat(last));
            by_variable.extend(
                secret
                    .variables
                    .iter()
                    .copied()
                    .zip(names.map(|name| required(&name))),
            );
        }
        by_variable.extend(
            OWN.iter()
                .map(|&name| (name, format!("${{ROXD_OWN_{name}:-{NOT_SET}}}"))),
        );
        by_variable.extend(HOSTED_ONLY.iter().map(|&name| (name, NOT_SET.to_owned())));
        by_variable.extend(
            SETTINGS
                .iter()
                .map(|&(name, value)| (name, value.replace(ORIGIN, &origin))),
        );
        let values = SECRETS.iter().map(|s| (s.name.to_owned(), s.kind));
        Self {
            local_origins,
            origin,
            by_variable,
            secrets: Secrets {
                values: values.collect(),
                identities: BTreeSet::new(),
            },
        }
    }

    /// The value of `name` in `container`, or nothing when a set has no such
    /// variable.
    pub fn of(&mut self, container: &str, name: &str, value: &str) -> Result<Option<String>> {
        if DROPPED.contains(&name) {
            return Ok(None);
        }
        if [CERTIFICATE_VAR, PRIVATE_KEY_VAR, CA_BUNDLE_VAR].contains(&name) {
            return Ok(Some(self.identity(container, name)));
        }
        if container == "minio" && name == "AWS_SECRET_ACCESS_KEY" {
            return Ok(Some(required(STORAGE_KEY)));
        }
        // An empty value switches the connection off, which "not-set" does not.
        if value.is_empty() && OWN.contains(&name) {
            return Ok(Some(format!("${{ROXD_OWN_{name}:-}}")));
        }
        if let Some(value) = self.by_variable.get(name) {
            return Ok(Some(value.clone()));
        }
        let key_name = name.ends_with("_KMS_KEY_ID");
        let secret = SECRET_WORDS.iter().any(|word| name.contains(word));
        if secret && !key_name && !PUBLIC.contains(&name) {
            bail!(
                "{container} reads {name}, which looks like a secret: say in {} what a set for people has instead",
                file!()
            );
        }
        Ok(Some(self.address(value)))
    }

    fn identity(&mut self, container: &str, name: &str) -> String {
        let Some(service) = RpcService::of_container(container) else {
            return NOT_SET.to_owned();
        };
        let identity = service.name();
        self.secrets.identities.insert(identity.to_owned());
        required(&match name {
            CERTIFICATE_VAR => certificate_variable(identity),
            PRIVATE_KEY_VAR => certificate_key_variable(identity),
            _ => AUTHORITY_VARIABLE.to_owned(),
        })
    }

    /// `value` with the installation's address and database password.
    fn address(&self, value: &str) -> String {
        let value = value.replace(
            "://user:password@",
            &format!("://user:{}@", required(DATABASE_PASSWORD)),
        );
        self.local_origins
            .iter()
            .fold(value, |value, origin| value.replace(origin, &self.origin))
    }

    /// What every installation makes for itself.
    pub fn secrets(self) -> Secrets {
        self.secrets
    }
}

/// The sign-in service's first setup, with the installation's own secrets.
/// `document` is the local stack's; it is written for the Compose file, where
/// `$` starts a value.
pub fn sign_in_setup(mut document: serde_json::Value) -> Result<String> {
    use crate::local::{identity, kickstart};

    // Mark structured secret fields before serializing so generated values do
    // not have to be known by this packaging boundary.
    let mut internal_keys = 0;
    let mut jwt_keys = 0;
    let requests = document["requests"].as_array_mut();
    for request in requests.into_iter().flatten() {
        if let Some(header) = request.pointer_mut("/body/webhook/headers/x-internal-auth-key") {
            *header = INTERNAL_MARK.into();
            internal_keys += 1;
        }
        if request["url"]
            .as_str()
            .is_some_and(|url| url.starts_with("/api/key/import/"))
            && let Some(secret) = request.pointer_mut("/body/key/secret")
        {
            *secret = JWT_MARK.into();
            jwt_keys += 1;
        }
    }
    let mut text = serde_json::to_string_pretty(&document)?.replace('$', "$$");
    let replaced = [
        (INTERNAL_MARK, INTERNAL_KEY),
        (JWT_MARK, JWT_KEY),
        (identity::FUSIONAUTH_API_KEY, IDENTITY_API_KEY),
        (identity::CLIENT_SECRET, IDENTITY_CLIENT),
        (kickstart::ADMIN_PASSWORD, IDENTITY_ADMIN),
    ];
    for (published, name) in replaced {
        if !text.contains(published) {
            bail!("the sign-in setup has no place for {name}");
        }
        text = text.replace(published, &required(name));
    }
    if internal_keys == 0 {
        bail!("the sign-in setup calls no service");
    }
    if jwt_keys != 1 {
        bail!("the sign-in setup must import exactly one JWT key");
    }
    Ok(text)
}

/// Stand-ins for generated secrets until `$` is escaped.
const INTERNAL_MARK: &str = "@internal-key@";
const JWT_MARK: &str = "@jwt-key@";

/// Fails when `text` still has a value this repository publishes. `published`
/// are the local stack's own values by name.
pub fn refuse_published(text: &str, published: &BTreeMap<String, String>) -> Result<()> {
    if text.contains("PRIVATE KEY-----") {
        bail!("the set holds a private key");
    }
    let secret = |name: &str| {
        !PUBLIC.contains(&name)
            && !name.ends_with("_KMS_KEY_ID")
            && SECRET_WORDS.iter().any(|word| name.contains(word))
    };
    for (name, value) in published.iter().filter(|(name, _)| secret(name)) {
        // A shorter value is an ordinary word; those are replaced by name.
        if value.len() >= 12 && text.contains(value.as_str()) {
            bail!("the set still holds the published value of {name}");
        }
    }
    if text.contains("user:password@") {
        bail!("the set still holds the published database password");
    }
    Ok(())
}
