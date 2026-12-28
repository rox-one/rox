//! Whose account a passkey signs in to, found by the passkey alone.

use sqlx::{PgPool, Row};

use super::webauthn::{StoredCredential, WebAuthnError, row_to_stored_credential};

/// A live passkey and the email its account signs in with.
#[derive(Debug)]
pub(crate) struct PasskeyOwner {
    pub(crate) credential: StoredCredential,
    pub(crate) email: String,
}

/// Finds the owner of an active passkey. An account linked to several profiles
/// signs in as its primary one, else as its oldest.
pub(crate) async fn find_passkey_owner(
    db: &PgPool,
    credential_id: &[u8],
) -> Result<Option<PasskeyOwner>, WebAuthnError> {
    let database_error = |error: sqlx::Error| WebAuthnError::Database(error.to_string());

    // `credential_id` is unique, so this reads one passkey and its account's
    // few links through their indexes.
    let row = sqlx::query(
        r#"
        SELECT
            wc.id, wc.account_id, wc.credential_id, wc.public_key_cose, wc.sign_count,
            wc.backup_eligible, wc.backup_state, wc.transports, wc.label, wc.revoked_at,
            SUBSTRING(l.user_profile_id FROM 7) AS email
        FROM webauthn_credentials wc
        INNER JOIN account_user_links l ON l.account_id = wc.account_id
        WHERE wc.credential_id = $1
          AND wc.revoked_at IS NULL
          AND l.user_profile_id LIKE 'macro|%'
        ORDER BY l.is_primary DESC, l.created_at
        LIMIT 1
        "#,
    )
    .bind(credential_id)
    .fetch_optional(db)
    .await
    .map_err(database_error)?;

    let Some(row) = row else {
        return Ok(None);
    };
    let email = row.try_get("email").map_err(database_error)?;
    Ok(Some(PasskeyOwner {
        credential: row_to_stored_credential(row)?,
        email,
    }))
}
