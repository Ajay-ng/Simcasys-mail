use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use simca_domain::{AppError, DomainResult};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

#[derive(Debug, Serialize)]
pub struct UserProfileOverview {
    pub email: String,
    pub full_name: String,
    pub display_name: String,
    pub phone_number: String,
    pub has_photo: bool,
    pub photo_url: Option<String>,
    pub account_status: String,
    pub mfa_enabled: bool,
    pub created_at: DateTime<Utc>,
    pub last_login_at: Option<DateTime<Utc>>,
    pub organization_name: Option<String>,
    pub organization_domain: Option<String>,
    pub assigned_role: Option<String>,
    pub rbac_roles: Vec<String>,
    pub department: String,
    pub designation: String,
    pub employee_id: String,
    pub location: String,
    pub mailbox_address: Option<String>,
    pub mailbox_status: Option<String>,
    pub mailbox_used_bytes: i64,
    pub mailbox_limit_bytes: Option<i64>,
}

#[derive(Debug, FromRow)]
struct UserBaseRow {
    email: String,
    full_name: String,
    display_name: String,
    phone_number: Option<String>,
    avatar_storage_key: Option<String>,
    status: String,
    mfa_enabled: bool,
    created_at: DateTime<Utc>,
    last_login_at: Option<DateTime<Utc>>,
}

#[derive(Debug, FromRow)]
struct MembershipDetailRow {
    membership_id: Uuid,
    role_type: String,
    department: String,
    designation: String,
    employee_id: String,
    location: String,
    contact_number: String,
    org_name: String,
    domain_name: Option<String>,
}

#[derive(Debug, FromRow)]
struct PrimaryMailboxRow {
    id: Uuid,
    email_address: String,
    status: String,
    storage_used_bytes: i64,
    storage_limit_bytes: Option<i64>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct UserPreferencesRow {
    pub user_id: Uuid,
    pub theme_mode: String,
    pub timezone: String,
    pub date_format: String,
    pub time_format: String,
    pub first_day_of_week: String,
    pub email_notifications: bool,
    pub in_app_notifications: bool,
    pub security_alerts: bool,
    pub default_reply_mode: String,
    pub include_signature_new: bool,
    pub include_signature_reply: bool,
    pub reply_to_address: String,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePreferencesInput {
    pub theme_mode: Option<String>,
    pub timezone: Option<String>,
    pub date_format: Option<String>,
    pub time_format: Option<String>,
    pub first_day_of_week: Option<String>,
    pub email_notifications: Option<bool>,
    pub in_app_notifications: Option<bool>,
    pub security_alerts: Option<bool>,
    pub default_reply_mode: Option<String>,
    pub include_signature_new: Option<bool>,
    pub include_signature_reply: Option<bool>,
    pub reply_to_address: Option<String>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct UserSignatureItem {
    pub id: Uuid,
    pub mailbox_id: Uuid,
    pub name: String,
    pub content_html: String,
    pub is_default: bool,
}

#[derive(Debug, Serialize)]
pub struct UserEmailSettingsResponse {
    pub mailbox_id: Option<Uuid>,
    pub primary_address: Option<String>,
    pub display_name: String,
    pub aliases: Vec<String>,
    pub signatures: Vec<UserSignatureItem>,
    pub default_reply_mode: String,
    pub include_signature_new: bool,
    pub include_signature_reply: bool,
    pub reply_to_address: String,
}

#[derive(Debug, Serialize, FromRow)]
pub struct ActiveSessionRow {
    pub id: Uuid,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub mfa_verified: bool,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct SecurityActivityRow {
    pub id: Uuid,
    pub action: String,
    pub ip_address: Option<String>,
    pub created_at: DateTime<Utc>,
}

pub async fn get_profile_overview(
    pool: &PgPool,
    user_id: Uuid,
    active_organization_id: Option<Uuid>,
) -> DomainResult<UserProfileOverview> {
    let user: UserBaseRow = sqlx::query_as(
        r#"
        SELECT email, full_name, display_name, phone_number, avatar_storage_key,
               status, mfa_enabled, created_at, last_login_at
        FROM users
        WHERE id = $1 AND deleted_at IS NULL
        "#,
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)?;

    let membership: Option<MembershipDetailRow> = if let Some(org_id) = active_organization_id {
        sqlx::query_as(
            r#"
            SELECT m.id AS membership_id, m.role_type, m.department, m.designation,
                   m.employee_id, m.location, m.contact_number, o.name AS org_name,
                   (SELECT d.domain_name FROM domains d
                    WHERE d.organization_id = o.id AND d.deleted_at IS NULL
                    ORDER BY d.is_primary DESC, d.created_at ASC LIMIT 1) AS domain_name
            FROM organization_memberships m
            JOIN organizations o ON o.id = m.organization_id
            WHERE m.user_id = $1 AND m.organization_id = $2
            "#,
        )
        .bind(user_id)
        .bind(org_id)
        .fetch_optional(pool)
        .await
        .map_err(AppError::internal)?
    } else {
        None
    };

    let mut rbac_roles = Vec::new();
    let mut mailbox: Option<PrimaryMailboxRow> = None;

    if let (Some(org_id), Some(ref mem)) = (active_organization_id, &membership) {
        let rows: Vec<(String,)> = sqlx::query_as(
            r#"
            SELECT r.name
            FROM org_role_assignments a
            JOIN org_roles r ON r.id = a.role_id
            WHERE a.organization_id = $1 AND a.membership_id = $2
            ORDER BY r.name ASC
            "#,
        )
        .bind(org_id)
        .bind(mem.membership_id)
        .fetch_all(pool)
        .await
        .map_err(AppError::internal)?;
        rbac_roles = rows.into_iter().map(|r| r.0).collect();

        mailbox = sqlx::query_as(
            r#"
            SELECT id, email_address, status, storage_used_bytes, storage_limit_bytes
            FROM mailboxes
            WHERE organization_id = $1 AND membership_id = $2 AND deleted_at IS NULL
            ORDER BY created_at ASC
            LIMIT 1
            "#,
        )
        .bind(org_id)
        .bind(mem.membership_id)
        .fetch_optional(pool)
        .await
        .map_err(AppError::internal)?;
    }

    let has_photo = user.avatar_storage_key.is_some();
    let phone = membership
        .as_ref()
        .map(|m| m.contact_number.clone())
        .filter(|s| !s.is_empty())
        .or(user.phone_number)
        .unwrap_or_default();

    Ok(UserProfileOverview {
        email: user.email,
        full_name: user.full_name.clone(),
        display_name: if user.display_name.is_empty() {
            user.full_name
        } else {
            user.display_name
        },
        phone_number: phone,
        has_photo,
        photo_url: if has_photo {
            Some("/api/v1/me/profile/photo".to_string())
        } else {
            None
        },
        account_status: user.status,
        mfa_enabled: user.mfa_enabled,
        created_at: user.created_at,
        last_login_at: user.last_login_at,
        organization_name: membership.as_ref().map(|m| m.org_name.clone()),
        organization_domain: membership.as_ref().and_then(|m| m.domain_name.clone()),
        assigned_role: membership.as_ref().map(|m| m.role_type.clone()),
        rbac_roles,
        department: membership
            .as_ref()
            .map(|m| m.department.clone())
            .unwrap_or_default(),
        designation: membership
            .as_ref()
            .map(|m| m.designation.clone())
            .unwrap_or_default(),
        employee_id: membership
            .as_ref()
            .map(|m| m.employee_id.clone())
            .unwrap_or_default(),
        location: membership
            .as_ref()
            .map(|m| m.location.clone())
            .unwrap_or_default(),
        mailbox_address: mailbox.as_ref().map(|m| m.email_address.clone()),
        mailbox_status: mailbox.as_ref().map(|m| m.status.clone()),
        mailbox_used_bytes: mailbox.as_ref().map(|m| m.storage_used_bytes).unwrap_or(0),
        mailbox_limit_bytes: mailbox.as_ref().and_then(|m| m.storage_limit_bytes),
    })
}

pub async fn update_personal_profile(
    pool: &PgPool,
    user_id: Uuid,
    active_organization_id: Option<Uuid>,
    full_name: &str,
    display_name: &str,
    phone_number: &str,
    location: &str,
) -> DomainResult<()> {
    sqlx::query(
        r#"
        UPDATE users
        SET full_name = $2,
            display_name = $3,
            phone_number = NULLIF($4, ''),
            updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL
        "#,
    )
    .bind(user_id)
    .bind(full_name.trim())
    .bind(display_name.trim())
    .bind(phone_number.trim())
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    if let Some(org_id) = active_organization_id {
        sqlx::query(
            r#"
            UPDATE organization_memberships
            SET contact_number = $3,
                location = $4,
                updated_at = now()
            WHERE user_id = $1 AND organization_id = $2
            "#,
        )
        .bind(user_id)
        .bind(org_id)
        .bind(phone_number.trim())
        .bind(location.trim())
        .execute(pool)
        .await
        .map_err(AppError::internal)?;
    }

    Ok(())
}

pub async fn set_avatar_metadata(
    pool: &PgPool,
    user_id: Uuid,
    storage_key: Option<&str>,
    content_type: Option<&str>,
    size_bytes: Option<i64>,
) -> DomainResult<Option<String>> {
    let prev: Option<(Option<String>,)> =
        sqlx::query_as("SELECT avatar_storage_key FROM users WHERE id = $1 AND deleted_at IS NULL")
            .bind(user_id)
            .fetch_optional(pool)
            .await
            .map_err(AppError::internal)?;

    sqlx::query(
        r#"
        UPDATE users
        SET avatar_storage_key = $2,
            avatar_content_type = $3,
            avatar_size_bytes = $4,
            updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL
        "#,
    )
    .bind(user_id)
    .bind(storage_key)
    .bind(content_type)
    .bind(size_bytes)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(prev.and_then(|p| p.0))
}

pub async fn get_avatar_metadata(
    pool: &PgPool,
    user_id: Uuid,
) -> DomainResult<Option<(String, String)>> {
    let row: Option<(Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT avatar_storage_key, avatar_content_type FROM users WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(match row {
        Some((Some(key), Some(ct))) => Some((key, ct)),
        _ => None,
    })
}

pub async fn get_or_init_preferences(
    pool: &PgPool,
    user_id: Uuid,
) -> DomainResult<UserPreferencesRow> {
    sqlx::query(
        r#"
        INSERT INTO user_preferences (user_id)
        VALUES ($1)
        ON CONFLICT (user_id) DO NOTHING
        "#,
    )
    .bind(user_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    sqlx::query_as::<_, UserPreferencesRow>(
        r#"
        SELECT user_id, theme_mode, timezone, date_format, time_format, first_day_of_week,
               email_notifications, in_app_notifications, security_alerts,
               default_reply_mode, include_signature_new, include_signature_reply,
               reply_to_address, updated_at
        FROM user_preferences
        WHERE user_id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn update_preferences(
    pool: &PgPool,
    user_id: Uuid,
    input: UpdatePreferencesInput,
) -> DomainResult<UserPreferencesRow> {
    let current = get_or_init_preferences(pool, user_id).await?;
    let theme_mode = match input.theme_mode.as_deref() {
        Some("light") => "light",
        Some("dark") => "dark",
        Some("system") => "system",
        _ => current.theme_mode.as_str(),
    };
    let time_format = match input.time_format.as_deref() {
        Some("12h") => "12h",
        Some("24h") => "24h",
        _ => current.time_format.as_str(),
    };
    let first_day = match input.first_day_of_week.as_deref() {
        Some("sunday") => "sunday",
        Some("monday") => "monday",
        _ => current.first_day_of_week.as_str(),
    };
    let reply_mode = match input.default_reply_mode.as_deref() {
        Some("reply_all") => "reply_all",
        Some("reply") => "reply",
        _ => current.default_reply_mode.as_str(),
    };

    sqlx::query_as::<_, UserPreferencesRow>(
        r#"
        UPDATE user_preferences
        SET theme_mode = $2,
            timezone = $3,
            date_format = $4,
            time_format = $5,
            first_day_of_week = $6,
            email_notifications = $7,
            in_app_notifications = $8,
            security_alerts = $9,
            default_reply_mode = $10,
            include_signature_new = $11,
            include_signature_reply = $12,
            reply_to_address = $13,
            updated_at = now()
        WHERE user_id = $1
        RETURNING user_id, theme_mode, timezone, date_format, time_format, first_day_of_week,
                  email_notifications, in_app_notifications, security_alerts,
                  default_reply_mode, include_signature_new, include_signature_reply,
                  reply_to_address, updated_at
        "#,
    )
    .bind(user_id)
    .bind(theme_mode)
    .bind(input.timezone.unwrap_or(current.timezone).trim())
    .bind(input.date_format.unwrap_or(current.date_format).trim())
    .bind(time_format)
    .bind(first_day)
    .bind(
        input
            .email_notifications
            .unwrap_or(current.email_notifications),
    )
    .bind(
        input
            .in_app_notifications
            .unwrap_or(current.in_app_notifications),
    )
    .bind(input.security_alerts.unwrap_or(current.security_alerts))
    .bind(reply_mode)
    .bind(
        input
            .include_signature_new
            .unwrap_or(current.include_signature_new),
    )
    .bind(
        input
            .include_signature_reply
            .unwrap_or(current.include_signature_reply),
    )
    .bind(
        input
            .reply_to_address
            .unwrap_or(current.reply_to_address)
            .trim(),
    )
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn get_email_settings(
    pool: &PgPool,
    user_id: Uuid,
    active_organization_id: Option<Uuid>,
) -> DomainResult<UserEmailSettingsResponse> {
    let prefs = get_or_init_preferences(pool, user_id).await?;
    let user_row: (String, String) = sqlx::query_as(
        "SELECT full_name, display_name FROM users WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)?;

    let display_name = if user_row.1.is_empty() {
        user_row.0
    } else {
        user_row.1
    };

    let mut mailbox_id: Option<Uuid> = None;
    let mut primary_address: Option<String> = None;
    let mut aliases: Vec<String> = Vec::new();
    let mut signatures: Vec<UserSignatureItem> = Vec::new();

    if let Some(org_id) = active_organization_id {
        let mbx: Option<(Uuid, String)> = sqlx::query_as(
            r#"
            SELECT mb.id, mb.email_address
            FROM mailboxes mb
            JOIN organization_memberships m ON m.id = mb.membership_id
            WHERE mb.organization_id = $1 AND m.user_id = $2 AND mb.deleted_at IS NULL
            ORDER BY mb.created_at ASC
            LIMIT 1
            "#,
        )
        .bind(org_id)
        .bind(user_id)
        .fetch_optional(pool)
        .await
        .map_err(AppError::internal)?;

        if let Some((mid, addr)) = mbx {
            mailbox_id = Some(mid);
            primary_address = Some(addr);

            let alias_rows: Vec<(String,)> = sqlx::query_as(
                "SELECT alias_address FROM mailbox_aliases WHERE organization_id = $1 AND target_mailbox_id = $2 AND status = 'active'",
            )
            .bind(org_id)
            .bind(mid)
            .fetch_all(pool)
            .await
            .map_err(AppError::internal)?;
            aliases = alias_rows.into_iter().map(|a| a.0).collect();

            signatures = sqlx::query_as(
                r#"
                SELECT id, mailbox_id, name, content_html, is_default
                FROM email_signatures
                WHERE organization_id = $1 AND mailbox_id = $2
                ORDER BY is_default DESC, created_at ASC
                "#,
            )
            .bind(org_id)
            .bind(mid)
            .fetch_all(pool)
            .await
            .map_err(AppError::internal)?;
        }
    }

    Ok(UserEmailSettingsResponse {
        mailbox_id,
        primary_address,
        display_name,
        aliases,
        signatures,
        default_reply_mode: prefs.default_reply_mode,
        include_signature_new: prefs.include_signature_new,
        include_signature_reply: prefs.include_signature_reply,
        reply_to_address: prefs.reply_to_address,
    })
}

pub async fn upsert_own_signature(
    pool: &PgPool,
    user_id: Uuid,
    active_organization_id: Uuid,
    name: &str,
    content_html: &str,
    is_default: bool,
) -> DomainResult<UserSignatureItem> {
    let mbx: Option<(Uuid,)> = sqlx::query_as(
        r#"
        SELECT mb.id
        FROM mailboxes mb
        JOIN organization_memberships m ON m.id = mb.membership_id
        WHERE mb.organization_id = $1 AND m.user_id = $2 AND mb.deleted_at IS NULL
        ORDER BY mb.created_at ASC
        LIMIT 1
        "#,
    )
    .bind(active_organization_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let mailbox_id = mbx
        .ok_or_else(|| AppError::Validation("No mailbox is assigned to your account.".into()))?
        .0;

    if is_default {
        sqlx::query("UPDATE email_signatures SET is_default = FALSE WHERE mailbox_id = $1")
            .bind(mailbox_id)
            .execute(pool)
            .await
            .map_err(AppError::internal)?;
    }

    sqlx::query_as::<_, UserSignatureItem>(
        r#"
        INSERT INTO email_signatures (organization_id, mailbox_id, name, content_html, is_default)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, mailbox_id, name, content_html, is_default
        "#,
    )
    .bind(active_organization_id)
    .bind(mailbox_id)
    .bind(name.trim())
    .bind(content_html)
    .bind(is_default)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn delete_own_signature(
    pool: &PgPool,
    user_id: Uuid,
    active_organization_id: Uuid,
    signature_id: Uuid,
) -> DomainResult<()> {
    let res = sqlx::query(
        r#"
        DELETE FROM email_signatures s
        USING mailboxes mb, organization_memberships m
        WHERE s.id = $1
          AND s.organization_id = $2
          AND s.mailbox_id = mb.id
          AND mb.membership_id = m.id
          AND m.user_id = $3
        "#,
    )
    .bind(signature_id)
    .bind(active_organization_id)
    .bind(user_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

pub async fn list_active_sessions(
    pool: &PgPool,
    user_id: Uuid,
) -> DomainResult<Vec<ActiveSessionRow>> {
    sqlx::query_as::<_, ActiveSessionRow>(
        r#"
        SELECT id, ip_address, user_agent, mfa_verified, created_at, expires_at
        FROM sessions
        WHERE user_id = $1
          AND revoked_at IS NULL
          AND expires_at > now()
        ORDER BY created_at DESC
        "#,
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn revoke_single_session(
    pool: &PgPool,
    user_id: Uuid,
    current_session_id: Uuid,
    target_session_id: Uuid,
) -> DomainResult<()> {
    if target_session_id == current_session_id {
        return Err(AppError::Validation(
            "Use Sign Out to end your current session.".into(),
        ));
    }
    let res = sqlx::query(
        "UPDATE sessions SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL",
    )
    .bind(target_session_id)
    .bind(user_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

pub async fn revoke_other_sessions(
    pool: &PgPool,
    user_id: Uuid,
    current_session_id: Uuid,
) -> DomainResult<u64> {
    let res = sqlx::query(
        "UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL",
    )
    .bind(user_id)
    .bind(current_session_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    Ok(res.rows_affected())
}

pub async fn get_security_activity(
    pool: &PgPool,
    user_id: Uuid,
) -> DomainResult<Vec<SecurityActivityRow>> {
    sqlx::query_as::<_, SecurityActivityRow>(
        r#"
        SELECT id, action, ip_address::text AS ip_address, created_at
        FROM audit_logs
        WHERE actor_user_id = $1
        ORDER BY created_at DESC
        LIMIT 20
        "#,
    )
    .bind(user_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}
