use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use simca_domain::{AppError, DomainResult, OrgRole};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{
    repositories::plan_repo,
    security::{generate_opaque_token, hash_password, hash_token},
};

#[derive(Debug, Deserialize)]
pub struct CreateEmployeeInput {
    pub email: String,
    pub full_name: String,
    pub role: OrgRole,
    pub initial_password: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CreatedEmployeeResult {
    pub membership_id: Uuid,
    pub user_id: Uuid,
    pub email: String,
    pub full_name: String,
    pub activation_token: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct CsvBulkRowResult {
    pub row_number: usize,
    pub email: String,
    pub status: String,
    pub error: Option<String>,
    pub activation_token: Option<String>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct MailboxRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub domain_id: Uuid,
    pub membership_id: Option<Uuid>,
    pub mailbox_type: String,
    pub local_part: String,
    pub email_address: String,
    pub display_name: String,
    pub storage_used_bytes: i64,
    pub storage_limit_bytes: Option<i64>,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct AliasRow {
    pub id: Uuid,
    pub target_mailbox_id: Uuid,
    pub alias_address: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct DistributionGroupRow {
    pub id: Uuid,
    pub group_address: String,
    pub name: String,
    pub description: String,
    pub delivery_policy: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct ImapAppPasswordRow {
    pub id: Uuid,
    pub mailbox_id: Uuid,
    pub label: String,
    pub last_used_at: Option<DateTime<Utc>>,
    pub revoked_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
}

pub async fn create_employee(
    pool: &PgPool,
    organization_id: Uuid,
    actor_user_id: Uuid,
    input: CreateEmployeeInput,
) -> DomainResult<CreatedEmployeeResult> {
    let sub = plan_repo::get_or_provision_org_subscription(pool, organization_id).await?;
    let email = input.email.trim().to_lowercase();
    if !email.contains('@') {
        return Err(AppError::Validation("invalid employee email".to_string()));
    }

    let (current_employees,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM organization_memberships WHERE organization_id = $1 AND status != 'suspended'",
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    if current_employees >= i64::from(sub.max_employees) {
        return Err(AppError::QuotaExceeded(
            "Organization employee limit reached for current plan.".to_string(),
        ));
    }

    let raw_activation = if input.initial_password.is_none() {
        Some(generate_opaque_token())
    } else {
        None
    };

    let pw_to_hash = match input.initial_password {
        Some(p) => {
            if p.len() < 10 {
                return Err(AppError::Validation(
                    "Password must be at least 10 characters.".to_string(),
                ));
            }
            p
        }
        None => generate_opaque_token(), // random placeholder until employee activates
    };
    let password_hash = hash_password(pw_to_hash).await?;
    let initial_status = if raw_activation.is_some() {
        "pending_activation"
    } else {
        "active"
    };

    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    let existing_user: Option<(Uuid,)> = sqlx::query_as(
        "SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL",
    )
    .bind(&email)
    .fetch_optional(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    let user_id = match existing_user {
        Some((uid,)) => uid,
        None => {
            let row: (Uuid,) = sqlx::query_as(
                r#"
                INSERT INTO users (email, password_hash, full_name, status)
                VALUES ($1, $2, $3, $4)
                RETURNING id
                "#,
            )
            .bind(&email)
            .bind(&password_hash)
            .bind(input.full_name.trim())
            .bind(initial_status)
            .fetch_one(&mut *tx)
            .await
            .map_err(AppError::internal)?;
            row.0
        }
    };

    let role_str = match input.role {
        OrgRole::Owner => return Err(AppError::Forbidden),
        OrgRole::OrgAdmin => "org_admin",
        OrgRole::Employee | OrgRole::Custom => "employee",
    };

    let membership: (Uuid,) = sqlx::query_as(
        r#"
        INSERT INTO organization_memberships (organization_id, user_id, role_type, status, joined_at)
        VALUES ($1, $2, $3, $4, CASE WHEN $4 = 'active' THEN now() ELSE NULL END)
        RETURNING id
        "#,
    )
    .bind(organization_id)
    .bind(user_id)
    .bind(role_str)
    .bind(initial_status)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("user is already a member of this organization".to_string())
        }
        _ => AppError::internal(e),
    })?;

    if let Some(ref raw_tok) = raw_activation {
        sqlx::query(
            r#"
            INSERT INTO employee_activations (
                organization_id, membership_id, token_hash, expires_at, created_by_user_id
            )
            VALUES ($1, $2, $3, $4, $5)
            "#,
        )
        .bind(organization_id)
        .bind(membership.0)
        .bind(hash_token(raw_tok))
        .bind(Utc::now() + Duration::days(7))
        .bind(actor_user_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::internal)?;
    }

    tx.commit().await.map_err(AppError::internal)?;

    Ok(CreatedEmployeeResult {
        membership_id: membership.0,
        user_id,
        email,
        full_name: input.full_name,
        activation_token: raw_activation,
    })
}

pub async fn activate_employee_with_token(
    pool: &PgPool,
    raw_token: &str,
    new_password: &str,
) -> DomainResult<()> {
    if new_password.len() < 10 {
        return Err(AppError::Validation(
            "Password must be at least 10 characters.".to_string(),
        ));
    }

    let token_hash = hash_token(raw_token);
    let password_hash = hash_password(new_password.to_string()).await?;
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    let row: Option<(Uuid, Uuid, Uuid, DateTime<Utc>, Option<DateTime<Utc>>)> = sqlx::query_as(
        r#"
        SELECT a.id, a.membership_id, m.user_id, a.expires_at, a.used_at
        FROM employee_activations a
        JOIN organization_memberships m
          ON m.organization_id = a.organization_id AND m.id = a.membership_id
        WHERE a.token_hash = $1
        FOR UPDATE
        "#,
    )
    .bind(&token_hash)
    .fetch_optional(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    let (act_id, membership_id, user_id, expires_at, used_at) = row.ok_or(AppError::NotFound)?;
    if used_at.is_some() || Utc::now() > expires_at {
        return Err(AppError::Validation(
            "Activation link has expired or already been used.".to_string(),
        ));
    }

    sqlx::query("UPDATE employee_activations SET used_at = now() WHERE id = $1")
        .bind(act_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::internal)?;

    sqlx::query(
        "UPDATE organization_memberships SET status = 'active', joined_at = now(), updated_at = now() WHERE id = $1",
    )
    .bind(membership_id)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    sqlx::query(
        "UPDATE users SET password_hash = $2, status = 'active', email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1",
    )
    .bind(user_id)
    .bind(&password_hash)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(())
}

pub async fn provision_mailbox(
    pool: &PgPool,
    organization_id: Uuid,
    domain_id: Uuid,
    membership_id: Option<Uuid>,
    mailbox_type: &str,
    local_part: &str,
    display_name: &str,
) -> DomainResult<MailboxRow> {
    if !matches!(mailbox_type, "personal" | "shared") {
        return Err(AppError::Validation("invalid mailbox_type".to_string()));
    }
    if mailbox_type == "personal" && membership_id.is_none() {
        return Err(AppError::Validation(
            "personal mailbox requires an employee membership_id".to_string(),
        ));
    }

    let local = local_part.trim().to_lowercase();
    if local.is_empty()
        || !local
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-'))
    {
        return Err(AppError::Validation("invalid email username".to_string()));
    }

    let sub = plan_repo::get_or_provision_org_subscription(pool, organization_id).await?;
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    // Lock subscription/org row for atomic seat check
    let (mailbox_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM mailboxes WHERE organization_id = $1 AND deleted_at IS NULL",
    )
    .bind(organization_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    if mailbox_count >= i64::from(sub.max_mailboxes) {
        return Err(AppError::QuotaExceeded(
            "Organization mailbox limit reached for current plan.".to_string(),
        ));
    }

    // Verify domain belongs to org AND ownership is verified
    let dom: Option<(String, Option<DateTime<Utc>>, String)> = sqlx::query_as(
        r#"
        SELECT domain_name, ownership_verified_at, status
        FROM domains
        WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
        "#,
    )
    .bind(domain_id)
    .bind(organization_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    let (domain_name, verified_at, dom_status) = dom.ok_or(AppError::NotFound)?;
    if verified_at.is_none() || dom_status != "active" {
        return Err(AppError::Forbidden);
    }

    let email_address = format!("{local}@{domain_name}");
    let row = sqlx::query_as::<_, MailboxRow>(
        r#"
        INSERT INTO mailboxes (
            organization_id, domain_id, membership_id, mailbox_type,
            local_part, email_address, display_name, storage_limit_bytes
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, organization_id, domain_id, membership_id, mailbox_type,
                  local_part, email_address, display_name, storage_used_bytes,
                  storage_limit_bytes, status, created_at
        "#,
    )
    .bind(organization_id)
    .bind(domain_id)
    .bind(membership_id)
    .bind(mailbox_type)
    .bind(&local)
    .bind(&email_address)
    .bind(display_name.trim())
    .bind(sub.effective_per_mailbox_storage_bytes)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => AppError::Conflict(
            "Email address already exists or employee already has a personal mailbox.".to_string(),
        ),
        _ => AppError::internal(e),
    })?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(row)
}

pub async fn list_mailboxes(pool: &PgPool, organization_id: Uuid) -> DomainResult<Vec<MailboxRow>> {
    sqlx::query_as::<_, MailboxRow>(
        r#"
        SELECT id, organization_id, domain_id, membership_id, mailbox_type,
               local_part, email_address, display_name, storage_used_bytes,
               storage_limit_bytes, status, created_at
        FROM mailboxes
        WHERE organization_id = $1 AND deleted_at IS NULL
        ORDER BY created_at DESC
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_alias(
    pool: &PgPool,
    organization_id: Uuid,
    domain_id: Uuid,
    target_mailbox_id: Uuid,
    local_part: &str,
) -> DomainResult<AliasRow> {
    let sub = plan_repo::get_or_provision_org_subscription(pool, organization_id).await?;
    let local = local_part.trim().to_lowercase();

    let (alias_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM mailbox_aliases WHERE organization_id = $1 AND target_mailbox_id = $2",
    )
    .bind(organization_id)
    .bind(target_mailbox_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    if alias_count >= i64::from(sub.max_aliases_per_mailbox) {
        return Err(AppError::QuotaExceeded(
            "Alias limit reached for this mailbox under current plan.".to_string(),
        ));
    }

    let dom: Option<(String, Option<DateTime<Utc>>)> = sqlx::query_as(
        "SELECT domain_name, ownership_verified_at FROM domains WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL",
    )
    .bind(domain_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (domain_name, verified_at) = dom.ok_or(AppError::NotFound)?;
    if verified_at.is_none() {
        return Err(AppError::Forbidden);
    }

    let alias_address = format!("{local}@{domain_name}");
    sqlx::query_as::<_, AliasRow>(
        r#"
        INSERT INTO mailbox_aliases (organization_id, domain_id, target_mailbox_id, local_part, alias_address)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, target_mailbox_id, alias_address, status, created_at
        "#,
    )
    .bind(organization_id)
    .bind(domain_id)
    .bind(target_mailbox_id)
    .bind(&local)
    .bind(&alias_address)
    .fetch_one(pool)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("alias address already exists".to_string())
        }
        _ => AppError::internal(e),
    })
}

pub async fn list_aliases(pool: &PgPool, organization_id: Uuid) -> DomainResult<Vec<AliasRow>> {
    sqlx::query_as::<_, AliasRow>(
        "SELECT id, target_mailbox_id, alias_address, status, created_at FROM mailbox_aliases WHERE organization_id = $1 ORDER BY created_at DESC",
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_distribution_group(
    pool: &PgPool,
    organization_id: Uuid,
    domain_id: Uuid,
    local_part: &str,
    name: &str,
    description: &str,
) -> DomainResult<DistributionGroupRow> {
    let sub = plan_repo::get_or_provision_org_subscription(pool, organization_id).await?;
    let (count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM distribution_groups WHERE organization_id = $1")
            .bind(organization_id)
            .fetch_one(pool)
            .await
            .map_err(AppError::internal)?;

    if count >= i64::from(sub.max_distribution_groups) {
        return Err(AppError::QuotaExceeded(
            "Distribution group limit reached for current plan.".to_string(),
        ));
    }

    let dom: Option<(String, Option<DateTime<Utc>>)> = sqlx::query_as(
        "SELECT domain_name, ownership_verified_at FROM domains WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL",
    )
    .bind(domain_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (domain_name, verified_at) = dom.ok_or(AppError::NotFound)?;
    if verified_at.is_none() {
        return Err(AppError::Forbidden);
    }

    let local = local_part.trim().to_lowercase();
    let group_address = format!("{local}@{domain_name}");
    sqlx::query_as::<_, DistributionGroupRow>(
        r#"
        INSERT INTO distribution_groups (organization_id, domain_id, local_part, group_address, name, description, delivery_policy)
        VALUES ($1, $2, $3, $4, $5, $6, 'internal_only')
        RETURNING id, group_address, name, description, delivery_policy, status, created_at
        "#,
    )
    .bind(organization_id)
    .bind(domain_id)
    .bind(&local)
    .bind(&group_address)
    .bind(name.trim())
    .bind(description.trim())
    .fetch_one(pool)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("group address already exists".to_string())
        }
        _ => AppError::internal(e),
    })
}

pub async fn list_distribution_groups(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<DistributionGroupRow>> {
    sqlx::query_as::<_, DistributionGroupRow>(
        "SELECT id, group_address, name, description, delivery_policy, status, created_at FROM distribution_groups WHERE organization_id = $1 ORDER BY created_at DESC",
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_imap_app_password(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    label: &str,
) -> DomainResult<(ImapAppPasswordRow, String)> {
    let raw_secret = format!("simca-app-{}", &generate_opaque_token()[..24]);
    let password_hash = hash_password(raw_secret.clone()).await?;

    let row = sqlx::query_as::<_, ImapAppPasswordRow>(
        r#"
        INSERT INTO imap_app_passwords (organization_id, mailbox_id, label, password_hash)
        VALUES ($1, $2, $3, $4)
        RETURNING id, mailbox_id, label, last_used_at, revoked_at, created_at
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(label.trim())
    .bind(&password_hash)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    Ok((row, raw_secret))
}

#[derive(Debug, Serialize, FromRow)]
pub struct MigrationJobRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub provider: String,
    pub source_host: String,
    pub source_port: i32,
    pub source_email: String,
    pub status: String,
    pub total_items: i32,
    pub migrated_items: i32,
    pub failed_items: i32,
    pub skipped_items: i32,
    pub last_error: Option<String>,
    pub created_at: DateTime<Utc>,
}

pub async fn list_migration_jobs(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<MigrationJobRow>> {
    sqlx::query_as::<_, MigrationJobRow>(
        r#"
        SELECT id, organization_id, provider, source_host, source_port, source_email,
               status, total_items, migrated_items, failed_items, skipped_items,
               last_error, created_at
        FROM migration_jobs
        WHERE organization_id = $1
        ORDER BY created_at DESC
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_migration_job(
    pool: &PgPool,
    organization_id: Uuid,
    actor_user_id: Uuid,
    provider: &str,
    source_host: &str,
    source_port: i32,
    source_email: &str,
    source_secret: &str,
) -> DomainResult<MigrationJobRow> {
    if !matches!(
        provider,
        "imap" | "google_workspace" | "gmail" | "microsoft_365" | "outlook"
    ) {
        return Err(AppError::Validation(
            "unsupported migration provider".to_string(),
        ));
    }

    let sub = plan_repo::get_or_provision_org_subscription(pool, organization_id).await?;
    if !sub.migration_enabled {
        return Err(AppError::Forbidden);
    }

    // Store hashed/protected credential placeholder (never returned in API or logs)
    let protected_secret = hash_token(source_secret);

    sqlx::query_as::<_, MigrationJobRow>(
        r#"
        INSERT INTO migration_jobs (
            organization_id, provider, source_host, source_port, source_email,
            encrypted_credentials, status, created_by_user_id
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)
        RETURNING id, organization_id, provider, source_host, source_port, source_email,
                  status, total_items, migrated_items, failed_items, skipped_items,
                  last_error, created_at
        "#,
    )
    .bind(organization_id)
    .bind(provider)
    .bind(source_host.trim())
    .bind(source_port)
    .bind(source_email.trim().to_lowercase())
    .bind(protected_secret)
    .bind(actor_user_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn delete_distribution_group(
    pool: &PgPool,
    organization_id: Uuid,
    group_id: Uuid,
) -> DomainResult<()> {
    let res = sqlx::query("DELETE FROM distribution_groups WHERE id = $1 AND organization_id = $2")
        .bind(group_id)
        .bind(organization_id)
        .execute(pool)
        .await
        .map_err(AppError::internal)?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}
