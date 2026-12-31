# static_file_service (sfs)

Uploads, stores and serves file attachments for documents, email and chat:
DynamoDB holds metadata, S3 holds bytes, presigned URLs handle upload. What a
file is attached to belongs to callers (`models_sfs` references).

## Gotchas

- A file stays pending in DynamoDB until the S3 create event
  (`src/api/event/s3_create.rs`) marks it uploaded; a client finishing a
  presigned PUT doesn't update file state.
- Every presigned upload requires `content_length`, caps it at 300 MiB and
  signs that exact size into the URL. DynamoDB atomically reserves owner quota
  and an issuance ticket before the URL is created. The S3 event worker accepts
  one matching version and removes replays or uploads whose reservation vanished.
  Files of the services themselves (`ROX_INTERNAL_USER_ID`) take no quota.
- Uploads by one owner meet on one quota row: write it only through
  `dynamodb/transaction.rs`, which retries a conflict and never reports it as a
  reached limit.
- Every route runs behind `agent_correlation_inbound::propagate`: a code-mode or
  routine dry-run credential is refused (403) outside its session's scope, and a
  personal bot's request goes by its owner's action modes, so a paused bot stores
  nothing. Keep new routes inside `app`.
- `tree_trace` and `dynamodb_client_test` are test-only Cargo features; never
  enable them in a deployed build.
