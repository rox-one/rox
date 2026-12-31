//! Branch creation handler.

use crate::{
    models::ValidatedGithubWebhookEvent,
    ports::{GithubSyncClient, GithubSyncRealtime, GithubSyncRepo},
};
use documents_core::ports::DocumentService;
use entity_access_core::models::{EditAccessLevel, EntityAccessReceipt, EntityType};
use github_pull_requests_core::ports::GithubPullRequestService;
use notification_core::service::NotificationIngress;

use super::GithubSyncServiceImpl;

impl<
    D: DocumentService,
    R: GithubSyncRepo,
    C: GithubSyncClient,
    G: GithubPullRequestService,
    N: NotificationIngress,
    P: GithubSyncRealtime,
> GithubSyncServiceImpl<D, R, C, G, N, P>
{
    /// Start the tasks a new branch is named after. Only a push that creates
    /// the branch counts, and only a task nobody has started moves, so later
    /// commits never take a task back from review.
    #[tracing::instrument(
        name = "github.branch.start_tasks",
        skip_all,
        fields(task_count = tracing::field::Empty)
    )]
    pub(crate) async fn handle_push(&self, event: &ValidatedGithubWebhookEvent) {
        let Some(branch) = event.created_branch() else {
            return;
        };
        let task_ids = self.extract_task_ids_from_text(event, branch).await;
        if task_ids.is_empty() {
            return;
        }
        let tasks = self.resolve_tasks(event, &task_ids).await;
        tracing::Span::current().record("task_count", tasks.doc_ids.len());
        if tasks.doc_ids.is_empty() {
            return;
        }

        let credited_user = self.notification_sender(event).await.sender_id;
        for doc_id in &tasks.doc_ids {
            // The task belongs to the event's installation: `resolve_tasks`
            // keeps no other.
            let access = EntityAccessReceipt::<EditAccessLevel>::dangerously_assert_internal_user(
                doc_id,
                EntityType::Document,
            );
            if let Err(error) = self
                .document_service
                .start_task(access, credited_user.clone())
                .await
            {
                tracing::error!(error=?error, doc_id=%doc_id, "failed to start the branch's task");
            }
        }
    }
}
