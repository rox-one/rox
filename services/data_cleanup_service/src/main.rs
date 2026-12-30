//! Counts or erases data whose retention time is over, once, and exits. A
//! self-hosted server runs it on a timer in place of the scheduled Lambdas.
#![recursion_limit = "256"]

mod domain;
mod inbound;
mod outbound;

use std::{
    process::ExitCode,
    time::{Duration, Instant},
};

use clap::Parser;
use notification_outbound::retention::PgNotificationRetentionRepository;
use rootcause::bail;
use rootcause::prelude::{IntoRootcause as _, Report, ResultExt as _};
use rox_env_var::env_vars;
use rox_event_broker_outbound::{
    kafka_event_publisher::KafkaEventPublisher, spawner::GlobalSpawner,
};
use service_urls::{StaticFileServiceUrl, SyncServiceUrl};
use sqlx::PgPool;
use static_file_service_client::StaticFileServiceClient;
use sync_service_client::SyncServiceClient;

use domain::{Bounds, Due, Erased, Job, JobReport, Mode};
use inbound::Cli;
use outbound::{
    EventBroker, chats, crm_trash, documents, email_attachments, email_pictures, link_attempts,
    message_files, notifications, projects, session,
};

env_vars! {
    struct DatabaseUrl;
    struct KafkaBrokers;
    struct InternalAuthKey;
}

/// How far this machine's clock may be from the database's in an erasing run.
const MAX_CLOCK_SKEW: chrono::TimeDelta = chrono::TimeDelta::minutes(5);

/// Something failed. What was not erased stays for the next run.
const EXIT_FAILED: u8 = 1;
/// Nothing was erased: the erase was not confirmed, or another run is active.
const EXIT_REFUSED: u8 = 3;

#[tokio::main]
async fn main() -> ExitCode {
    let cli = Cli::parse();
    // Not `rox_entrypoint`: it logs to stdout, and stdout is the report.
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("warn,data_cleanup=info")),
        )
        .with_writer(std::io::stderr)
        .with_ansi(false)
        .init();

    match run(&cli).await {
        Ok(code) => code,
        Err(error) => {
            tracing::error!(error = ?error, "the clean-up run failed");
            ExitCode::from(EXIT_FAILED)
        }
    }
}

async fn run(cli: &Cli) -> Result<ExitCode, Report> {
    let mode = cli.mode();
    if mode == Mode::Erase {
        // The queue and event clients take a missing one for production.
        rox_env::Environment::new_from_env().context("ENVIRONMENT is needed to erase")?;
    }
    let options = session::options(DatabaseUrl::new()?.as_ref(), mode)?;
    let target = format!(
        "{} on {}",
        options.get_database().unwrap_or("the default database"),
        options.get_host()
    );
    if mode == Mode::Erase && !inbound::confirmed(cli, &target) {
        return Ok(ExitCode::from(EXIT_REFUSED));
    }

    let pool = session::connect(options).await?;
    let mut lock = pool.acquire().await?;
    if mode == Mode::Erase && !session::lock_run(&mut lock).await? {
        eprintln!("data_cleanup: another run is erasing, nothing done");
        return Ok(ExitCode::from(EXIT_REFUSED));
    }

    let now = session::now(&pool).await?;
    // Some of the shared deletions read this machine's clock.
    let skew = (chrono::Utc::now() - now).abs();
    if mode == Mode::Erase && skew > MAX_CLOCK_SKEW {
        bail!("this machine's clock and the database's differ by {skew}, nothing erased");
    }
    let bounds = Bounds {
        now,
        limit: cli.limit,
        list: cli.list,
        stop_at: Instant::now() + Duration::from_secs(cli.max_seconds),
    };
    let mut reports = Vec::new();
    for job in cli.distinct_jobs() {
        reports.push(run_job(job, mode, &pool, &bounds).await);
    }

    if cli.json {
        println!("{}", serde_json::to_string(&reports)?);
    } else {
        print!("{}", inbound::render_text(&reports));
    }
    // Closing the session frees the run lock.
    lock.close().await?;

    Ok(if reports.iter().all(JobReport::succeeded) {
        ExitCode::SUCCESS
    } else {
        ExitCode::from(EXIT_FAILED)
    })
}

/// Run one job. An error ends this job only: the others still run.
#[tracing::instrument(name = "data_cleanup.job", skip(pool, bounds))]
async fn run_job(job: Job, mode: Mode, pool: &PgPool, bounds: &Bounds) -> JobReport {
    let mut report = JobReport {
        job,
        due: None,
        erased: None,
        stopped_by_error: false,
    };
    match due(job, pool, bounds).await {
        Ok(due) => {
            tracing::info!(due = due.count, held = due.held, "counted what is due");
            let nothing_to_do = due.count == 0 && due.held == 0;
            report.due = Some(due);
            if mode == Mode::Preview || nothing_to_do {
                return report;
            }
        }
        Err(error) => {
            tracing::error!(error = ?error, "could not count what is due");
            report.stopped_by_error = true;
            return report;
        }
    }
    match erase(job, pool, bounds).await {
        Ok((erased, finished)) => {
            tracing::info!(
                erased = erased.erased,
                queued = erased.queued,
                failed = erased.failed.len(),
                "job finished"
            );
            report.erased = Some(erased);
            report.stopped_by_error = !finished;
        }
        Err(error) => {
            tracing::error!(error = ?error, "the job stopped");
            report.stopped_by_error = true;
        }
    }
    report
}

async fn due(job: Job, pool: &PgPool, bounds: &Bounds) -> Result<Due, Report> {
    match job {
        Job::Chats => chats::due(pool, bounds).await,
        Job::Documents => documents::due(pool, bounds).await,
        Job::Projects => projects::due(pool, bounds).await,
        Job::CrmTrash => crm_trash::due(pool, bounds).await,
        Job::Notifications => notifications::due(pool, bounds).await,
        Job::LinkAttempts => link_attempts::due(pool, bounds).await,
        Job::EmailAttachments => email_attachments::due(pool, bounds).await,
        Job::EmailPictures => email_pictures::due(pool, bounds).await,
        Job::MessageFiles => {
            message_files::due(pool, &stored_files()?, &document_contents()?, bounds).await
        }
    }
}

/// What the job erased, and whether it got to its end.
async fn erase(job: Job, pool: &PgPool, bounds: &Bounds) -> Result<(Erased, bool), Report> {
    let erased = match job {
        Job::Chats => chats::erase(pool, &event_broker()?, bounds).await?,
        Job::Documents => {
            let queue = sqs_client::SQS::new(rox_aws_config::sqs_client().await)
                .document_delete_queue(rox_queues::DocumentDeleteQueue::new().as_ref());
            documents::erase(pool, &event_broker()?, &queue, bounds).await?
        }
        Job::Projects => projects::erase(pool, &event_broker()?, bounds).await?,
        Job::CrmTrash => return crm_trash::erase(pool, event_broker()?, bounds).await,
        Job::Notifications => {
            notifications::erase(PgNotificationRetentionRepository::new(pool.clone()), bounds)
                .await?
        }
        Job::LinkAttempts => link_attempts::erase(pool, bounds).await?,
        Job::EmailAttachments => {
            let queue = sqs_client::SQS::new(rox_aws_config::sqs_client().await)
                .sfs_delete_queue(rox_queues::SfsDeleteQueue::new().as_ref());
            email_attachments::erase(pool, &queue, bounds).await?
        }
        Job::EmailPictures => email_pictures::erase(pool, &stored_files()?, bounds).await?,
        Job::MessageFiles => {
            message_files::erase(pool, &stored_files()?, &document_contents()?, bounds).await?
        }
    };
    Ok((erased, true))
}

fn stored_files() -> Result<StaticFileServiceClient, Report> {
    StaticFileServiceClient::try_new_without_redirects(
        InternalAuthKey::new()?.as_ref().to_owned(),
        StaticFileServiceUrl::new()?.to_string(),
    )
    .into_rootcause()
}

fn document_contents() -> Result<SyncServiceClient, Report> {
    Ok(SyncServiceClient::new_without_redirects(
        InternalAuthKey::new()?.as_ref().to_owned(),
        SyncServiceUrl::new()?.to_string(),
    ))
}

fn event_broker() -> Result<EventBroker, Report> {
    Ok(EventBroker::new(
        KafkaEventPublisher::new(KafkaBrokers::new()?.as_ref())
            .context("failed to create kafka event publisher")?,
        GlobalSpawner,
    ))
}
