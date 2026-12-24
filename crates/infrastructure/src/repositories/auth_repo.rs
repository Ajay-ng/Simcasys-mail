use chrono::{DateTime, Utc};
use serde::Serialize;
use simca_domain::{AppError, AuthUser, DomainResult, OrgRole, Permission, TenantContext};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

#[derive(Debug, FromRow)]
pub struct UserRow {
    pub id: Uuid,
    pub email: String,
    pub password_hash: String,
    pub full_name: String,
    pub is_super_admin: bool,
    pub status: String,
}

#[derive(Debug, Serialize, FromRow)]
pub struct UserOrgSummary {
    pub organization_id: Uuid,
    pub name: String,
    pub slug: String,
    pub role_type: String,
    pub membership_status: String,
    pub organization_status: String,
}

pub async fn find_user_by_email(pool: &PgPool, email: &str) -> DomainResult<Option<UserRow>> {
    sqlx::query_as::<_, UserRow>(
        r#"
        SELECT id, email, password_hash, full_name, is_super_admin, status
        FROM users
        WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL
        "#,
    )
    .bind(email)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn list_user_organizations(
    pool: &PgPool,
    user_id: Uuid,
) -> DomainResult<Vec<UserOrgSummary>> {
    sqlx::query_as::<_, UserOrgSummary>(
        r#"
        SELECT
            o.id AS organization_id,
            o.name,
            o.slug,
            m.role_type,
            m.status AS membership_status,
            o.status AS organization_status
        FROM organization_memberships m
        JOIN organizations o ON o.id = m.organization_id
        WHERE m.user_id = $1
          AND m.status = 'active'
          AND o.deleted_at IS NULL
        ORDER BY o.name ASC
        "#,
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_session(
    pool: &PgPool,
    user_id: Uuid,
    active_organization_id: Option<Uuid>,
    token_hash: &str,
    refresh_token_hash: &str,
    csrf_token: &str,
    mfa_verified: bool,
    expires_at: DateTime<Utc>,
    refresh_expires_at: DateTime<Utc>,
    ip_address: Option<&str>,
    user_agent: Option<&str>,
) -> DomainResult<Uuid> {
    let row: (Uuid,) = sqlx::query_as(
        r#"
        INSERT INTO sessions (
            user_id, active_organization_id, token_hash, refresh_token_hash,
            csrf_token, mfa_verified, expires_at, refresh_expires_at, ip_address, user_agent
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        RETURNING id
        "#,
    )
    .bind(user_id)
    .bind(active_organization_id)
    .bind(token_hash)
    .bind(refresh_token_hash)
    .bind(csrf_token)
    .bind(mfa_verified)
    .bind(expires_at)
    .bind(refresh_expires_at)
    .bind(ip_address)
    .bind(user_agent)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    let _ = sqlx::query("UPDATE users SET last_login_at = now() WHERE id = $1")
        .bind(user_id)
        .execute(pool)
        .await;

    Ok(row.0)
}

#[derive(Debug, FromRow)]
struct SessionLookupRow {
    session_id: Uuid,
    user_id: Uuid,
    email: String,
    full_name: String,
    is_super_admin: bool,
    user_status: String,
    active_organization_id: Option<Uuid>,
    csrf_token: String,
}

pub async fn resolve_session_user(
    pool: &PgPool,
    token_hash: &str,
) -> DomainResult<Option<(AuthUser, Option<Uuid>)>> {
    let row = sqlx::query_as::<_, SessionLookupRow>(
        r#"
        SELECT
            s.id AS session_id,
            u.id AS user_id,
            u.email,
            u.full_name,
            u.is_super_admin,
            u.status AS user_status,
            s.active_organization_id,
            s.csrf_token
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = $1
          AND s.revoked_at IS NULL
          AND s.expires_at > now()
          AND u.deleted_at IS NULL
        "#,
    )
    .bind(token_hash)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    match row {
        Some(r) if r.user_status == "active" => Ok(Some((
            AuthUser {
                user_id: r.user_id,
                session_id: r.session_id,
                email: r.email,
                full_name: r.full_name,
                is_super_admin: r.is_super_admin,
                csrf_token: r.csrf_token,
            },
            r.active_organization_id,
        ))),
        _ => Ok(None),
    }
}

#[derive(Debug, FromRow)]
struct MembershipLookupRow {
    membership_id: Uuid,
    role_type: String,
    custom_permissions: Option<serde_json::Value>,
    org_status: String,
}

pub async fn resolve_tenant_context(
    pool: &PgPool,
    user: &AuthUser,
    organization_id: Uuid,
) -> DomainResult<TenantContext> {
    let row = sqlx::query_as::<_, MembershipLookupRow>(
        r#"
        SELECT
            m.id AS membership_id,
            m.role_type,
            r.permissions AS custom_permissions,
            o.status AS org_status
        FROM organization_memberships m
        JOIN organizations o ON o.id = m.organization_id
        LEFT JOIN organization_roles r
            ON r.organization_id = m.organization_id AND r.id = m.custom_role_id
        WHERE m.user_id = $1
          AND m.organization_id = $2
          AND m.status = 'active'
          AND o.deleted_at IS NULL
        "#,
    )
    .bind(user.user_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::Forbidden)?;

    if row.org_status == "suspended" {
        return Err(AppError::Forbidden);
    }

    let role = OrgRole::from_db(&row.role_type).ok_or(AppError::Forbidden)?;
    let custom_permissions: Vec<Permission> = row
        .custom_permissions
        .and_then(|v| serde_json::from_value(v).ok())
        .unwrap_or_default();

    Ok(TenantContext {
        user_id: user.user_id,
        session_id: user.session_id,
        organization_id,
        membership_id: row.membership_id,
        role,
        custom_permissions,
    })
}

pub async fn switch_session_organization(
    pool: &PgPool,
    user: &AuthUser,
    target_org_id: Uuid,
) -> DomainResult<TenantContext> {
    // Verify active membership before mutating session context
    let ctx = resolve_tenant_context(pool, user, target_org_id).await?;

    sqlx::query(
        r#"
        UPDATE sessions
        SET active_organization_id = $1, last_seen_at = now()
        WHERE id = $2 AND user_id = $3 AND revoked_at IS NULL
        "#,
    )
    .bind(target_org_id)
    .bind(user.session_id)
    .bind(user.user_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(ctx)
}

pub async fn revoke_session(pool: &PgPool, session_id: Uuid, user_id: Uuid) -> DomainResult<()> {
    sqlx::query(
        r#"
        UPDATE sessions SET revoked_at = now()
        WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
        "#,
    )
    .bind(session_id)
    .bind(user_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    Ok(())
}

pub async fn rotate_session_tokens(
    pool: &PgPool,
    current_refresh_hash: &str,
    new_token_hash: &str,
    new_refresh_hash: &str,
    new_expires_at: DateTime<Utc>,
    new_refresh_expires_at: DateTime<Utc>,
) -> DomainResult<Option<(Uuid, String)>> {
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    let row: Option<(Uuid, Uuid, String)> = sqlx::query_as(
        r#"
        SELECT s.id, s.user_id, s.csrf_token
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.refresh_token_hash = $1
          AND s.revoked_at IS NULL
          AND s.refresh_expires_at > now()
          AND u.status = 'active'
          AND u.deleted_at IS NULL
        FOR UPDATE
        "#,
    )
    .bind(current_refresh_hash)
    .fetch_optional(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    let Some((session_id, user_id, csrf_token)) = row else {
        return Ok(None);
    };

    sqlx::query(
        r#"
        UPDATE sessions
        SET token_hash = $2,
            refresh_token_hash = $3,
            expires_at = $4,
            refresh_expires_at = $5,
            last_seen_at = now()
        WHERE id = $1
        "#,
    )
    .bind(session_id)
    .bind(new_token_hash)
    .bind(new_refresh_hash)
    .bind(new_expires_at)
    .bind(new_refresh_expires_at)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(Some((user_id, csrf_token)))
}

pub async fn create_password_reset_token(
    pool: &PgPool,
    user_id: Uuid,
    token_hash: &str,
    expires_at: DateTime<Utc>,
) -> DomainResult<()> {
    sqlx::query(
        r#"
        INSERT INTO password_resets (user_id, token_hash, expires_at)
        VALUES ($1, $2, $3)
        "#,
    )
    .bind(user_id)
    .bind(token_hash)
    .bind(expires_at)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    Ok(())
}

pub async fn confirm_password_reset(
    pool: &PgPool,
    token_hash: &str,
    new_password_hash: &str,
) -> DomainResult<Uuid> {
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    let row: Option<(Uuid, Uuid, DateTime<Utc>, Option<DateTime<Utc>>)> = sqlx::query_as(
        r#"
        SELECT id, user_id, expires_at, used_at
        FROM password_resets
        WHERE token_hash = $1
        FOR UPDATE
        "#,
    )
    .bind(token_hash)
    .fetch_optional(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    let (reset_id, user_id, expires_at, used_at) = row.ok_or(AppError::NotFound)?;
    if used_at.is_some() || Utc::now() > expires_at {
        return Err(AppError::Validation(
            "Password reset token has expired or already been used.".to_string(),
        ));
    }

    sqlx::query("UPDATE password_resets SET used_at = now() WHERE id = $1")
        .bind(reset_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::internal)?;

    sqlx::query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1")
        .bind(user_id)
        .bind(new_password_hash)
        .execute(&mut *tx)
        .await
        .map_err(AppError::internal)?;

    // Revoke all active sessions on password reset
    sqlx::query("UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL")
        .bind(user_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(user_id)
}

pub async fn record_audit_log(
    pool: &PgPool,
    organization_id: Option<Uuid>,
    actor_user_id: Option<Uuid>,
    action: &str,
    target_type: &str,
    target_id: Option<&str>,
    metadata: serde_json::Value,
    ip_address: Option<&str>,
) -> DomainResult<()> {
    sqlx::query(
        r#"
        INSERT INTO audit_logs (
            organization_id, actor_user_id, action, target_type, target_id, metadata, ip_address
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        "#,
    )
    .bind(organization_id)
    .bind(actor_user_id)
    .bind(action)
    .bind(target_type)
    .bind(target_id)
    .bind(metadata)
    .bind(ip_address)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(())
}
