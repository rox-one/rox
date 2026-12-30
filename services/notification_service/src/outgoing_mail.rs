//! How this deployment sends notification emails: from which address, and over SES or SMTP.

#[cfg(test)]
mod test;

use crate::config::Config;
use anyhow::Context;
use notification_outbound::email::EmailTransport;
use rox_env::Environment;
use rox_user_id::email::EmailStr;
use ses_client::SmtpConfig;

const DEFAULT_SMTP_PORT: u16 = 587;

/// The SMTP settings as configured. An empty value counts as unset.
#[derive(Clone, Copy, Default)]
struct SmtpSettings<'a> {
    host: Option<&'a str>,
    port: Option<&'a str>,
    username: Option<&'a str>,
    password: Option<&'a str>,
    tls: Option<&'a str>,
}

/// The configured SMTP relay, or SES when no relay with a login is configured.
pub(crate) fn transport(
    config: &Config,
    ses: aws_sdk_sesv2::Client,
) -> anyhow::Result<EmailTransport> {
    let relay = relay(SmtpSettings {
        host: config.smtp_host.value(),
        port: config.smtp_port.value(),
        username: config.smtp_username.value(),
        password: config.smtp_password.value(),
        tls: config.smtp_tls.value(),
    })?;
    Ok(match relay {
        Some(relay) => {
            tracing::info!("sending notification emails over SMTP");
            EmailTransport::Smtp(relay)
        }
        None => {
            tracing::info!("sending notification emails through SES");
            EmailTransport::Ses(ses)
        }
    })
}

fn relay(settings: SmtpSettings<'_>) -> anyhow::Result<Option<SmtpConfig>> {
    let port = match settings.port {
        Some(port) if !port.is_empty() => port.parse().context("SMTP_PORT is not a port")?,
        _ => DEFAULT_SMTP_PORT,
    };
    let set = |value: Option<&str>| value.is_some_and(|value| !value.is_empty());
    // A host on its own is a stack without a relay login. Half a login is a mistake that
    // would otherwise send mail nowhere, unnoticed.
    if set(settings.username) != set(settings.password)
        || (set(settings.username) && !set(settings.host))
    {
        anyhow::bail!("SMTP needs all of SMTP_HOST, SMTP_USERNAME and SMTP_PASSWORD");
    }
    Ok(SmtpConfig::with_login(
        settings.host,
        port,
        settings.username,
        settings.password,
        settings.tls,
    ))
}

/// The address notification emails come from.
pub(crate) fn sender_address(config: &Config) -> anyhow::Result<String> {
    sender(
        config.notification_sender_address.value(),
        config.sender_base_address.as_ref(),
        config.environment,
    )
}

fn sender(
    configured: Option<&str>,
    base_address: &str,
    environment: Environment,
) -> anyhow::Result<String> {
    if let Some(address) = configured.filter(|address| !address.is_empty()) {
        // A display name here would break the From header of mail sent on a person's behalf.
        EmailStr::parse_from_str(address)
            .map_err(|_| anyhow::anyhow!("NOTIFICATION_SENDER_ADDRESS is not an email address"))?;
        return Ok(address.to_owned());
    }
    let suffix = match environment {
        Environment::Production => "",
        Environment::Develop => "-dev",
        Environment::Local => "-local",
    };
    Ok(format!("no-reply{suffix}@{base_address}"))
}
