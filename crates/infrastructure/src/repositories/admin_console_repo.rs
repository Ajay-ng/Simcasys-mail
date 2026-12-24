use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use simca_domain::{can_modify_target_membership, AppError, DomainResult, OrgRole};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::security::hash_password;

#[derive(Debug, Serialize, FromRow)]
pub struct EmailSignatureRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub mailbox_id: Uuid,
    pub name: String,
    pub content_html: String,
    pub is_default: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OrgRbacRoleRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub name: String,
    pub description: String,
    pub permissions: serde_json::Value,
    pub is_builtin: bool,
    pub assigned_count: i64,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OrgRoleAssignmentRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub role_id: Uuid,
    pub membership_id: Uuid,
    pub user_id: Uuid,
    pub full_name: String,
    pub email: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OrgSecurityPolicyRow {
    pub organization_id: Uuid,
    pub spam_action: String,
    pub allowed_senders: serde_json::Value,
    pub blocked_senders: serde_json::Value,
    pub phishing_protection: bool,
    pub malware_scan: bool,
    pub attachment_scan: bool,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct QuarantinedMessageRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub mailbox_id: Option<Uuid>,
    pub sender_address: String,
    pub recipient_address: String,
    pub subject: String,
    pub reason: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct DataSubjectRequestRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub request_type: String,
    pub requester_email: String,
    pub status: String,
    pub assigned_to_user_id: Option<Uuid>,
    pub notes: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct InvitationRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub email: String,
    pub role_type: String,
    pub status: String,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct SecurityOverview {
    pub total_members: i64,
    pub active_admins: i64,
    pub mfa_enabled_count: i64,
    pub suspended_accounts_count: i64,
    pub quarantined_count: i64,
    pub open_dsr_count: i64,
}

#[derive(Debug, Deserialize)]
pub struct UpdateMemberProfileInput {
    pub full_name: Option<String>,
    pub department: Option<String>,
    pub designation: Option<String>,
    pub employee_id: Option<String>,
    pub location: Option<String>,
    pub contact_number: Option<String>,
}

pub async fn update_member_profile(
    pool: &PgPool,
    organization_id: Uuid,
    membership_id: Uuid,
    input: UpdateMemberProfileInput,
) -> DomainResult<()> {
    let row: Option<(Uuid,)> = sqlx::query_as(
        "SELECT user_id FROM organization_memberships WHERE id = $1 AND organization_id = $2",
    )
    .bind(membership_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (user_id,) = row.ok_or(AppError::NotFound)?;
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    if let Some(name) = input
        .full_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        sqlx::query("UPDATE users SET full_name = $2, updated_at = now() WHERE id = $1")
            .bind(user_id)
            .bind(name)
            .execute(&mut *tx)
            .await
            .map_err(AppError::internal)?;
    }

    sqlx::query(
        r#"
        UPDATE organization_memberships
        SET department = COALESCE($3, department),
            designation = COALESCE($4, designation),
            employee_id = COALESCE($5, employee_id),
            location = COALESCE($6, location),
            contact_number = COALESCE($7, contact_number),
            updated_at = now()
        WHERE id = $1 AND organization_id = $2
        "#,
    )
    .bind(membership_id)
    .bind(organization_id)
    .bind(input.department)
    .bind(input.designation)
    .bind(input.employee_id)
    .bind(input.location)
    .bind(input.contact_number)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(())
}

pub async fn reset_member_password(
    pool: &PgPool,
    organization_id: Uuid,
    actor_role: OrgRole,
    membership_id: Uuid,
    new_password: &str,
    force_change: bool,
) -> DomainResult<()> {
    if new_password.len() < 10 {
        return Err(AppError::Validation(
            "Password must be at least 10 characters.".to_string(),
        ));
    }
    let row: Option<(Uuid, String)> = sqlx::query_as(
        "SELECT user_id, role_type FROM organization_memberships WHERE id = $1 AND organization_id = $2",
    )
    .bind(membership_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (user_id, role_str) = row.ok_or(AppError::NotFound)?;
    let target_role = OrgRole::from_db(&role_str).ok_or(AppError::Forbidden)?;
    if !can_modify_target_membership(actor_role, target_role, None) {
        return Err(AppError::Forbidden);
    }

    let pw_hash = hash_password(new_password.to_string()).await?;
    let mut tx = pool.begin().await.map_err(AppError::internal)?;
    sqlx::query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1")
        .bind(user_id)
        .bind(pw_hash)
        .execute(&mut *tx)
        .await
        .map_err(AppError::internal)?;

    sqlx::query(
        "UPDATE organization_memberships SET force_password_change = $3, updated_at = now() WHERE id = $1 AND organization_id = $2",
    )
    .bind(membership_id)
    .bind(organization_id)
    .bind(force_change)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(())
}

pub async fn set_member_tfa_status(
    pool: &PgPool,
    organization_id: Uuid,
    actor_role: OrgRole,
    membership_id: Uuid,
    enabled: bool,
) -> DomainResult<()> {
    let row: Option<(Uuid, String)> = sqlx::query_as(
        "SELECT user_id, role_type FROM organization_memberships WHERE id = $1 AND organization_id = $2",
    )
    .bind(membership_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (user_id, role_str) = row.ok_or(AppError::NotFound)?;
    let target_role = OrgRole::from_db(&role_str).ok_or(AppError::Forbidden)?;
    if !can_modify_target_membership(actor_role, target_role, None) {
        return Err(AppError::Forbidden);
    }

    sqlx::query("UPDATE users SET mfa_enabled = $2, updated_at = now() WHERE id = $1")
        .bind(user_id)
        .bind(enabled)
        .execute(pool)
        .await
        .map_err(AppError::internal)?;

    Ok(())
}

pub async fn list_mailbox_signatures(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
) -> DomainResult<Vec<EmailSignatureRow>> {
    sqlx::query_as::<_, EmailSignatureRow>(
        r#"
        SELECT id, organization_id, mailbox_id, name, content_html, is_default, created_at, updated_at
        FROM email_signatures
        WHERE organization_id = $1 AND mailbox_id = $2
        ORDER BY is_default DESC, created_at DESC
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn upsert_mailbox_signature(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    name: &str,
    content_html: &str,
    is_default: bool,
) -> DomainResult<EmailSignatureRow> {
    let mut tx = pool.begin().await.map_err(AppError::internal)?;
    if is_default {
        sqlx::query(
            "UPDATE email_signatures SET is_default = FALSE WHERE organization_id = $1 AND mailbox_id = $2",
        )
        .bind(organization_id)
        .bind(mailbox_id)
        .execute(&mut *tx)
        .await
        .map_err(AppError::internal)?;
    }

    let row = sqlx::query_as::<_, EmailSignatureRow>(
        r#"
        INSERT INTO email_signatures (organization_id, mailbox_id, name, content_html, is_default)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, organization_id, mailbox_id, name, content_html, is_default, created_at, updated_at
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(name.trim())
    .bind(content_html)
    .bind(is_default)
    .fetch_one(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(row)
}

pub async fn list_org_invitations(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<InvitationRow>> {
    sqlx::query_as::<_, InvitationRow>(
        r#"
        SELECT id, organization_id, email, role_type, status, expires_at, created_at
        FROM organization_invitations
        WHERE organization_id = $1
        ORDER BY created_at DESC
        LIMIT 100
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn revoke_org_invitation(
    pool: &PgPool,
    organization_id: Uuid,
    invitation_id: Uuid,
) -> DomainResult<()> {
    let res = sqlx::query(
        "UPDATE organization_invitations SET status = 'revoked' WHERE id = $1 AND organization_id = $2 AND status = 'pending'",
    )
    .bind(invitation_id)
    .bind(organization_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

pub async fn ensure_and_list_org_roles(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<OrgRbacRoleRow>> {
    const BUILTIN_ROLES: [(&str, &str, &[&str]); 8] = [
        (
            "Super Administrator",
            "Full access to all features across the organization.",
            &[
                "users.view", "users.create", "users.edit", "users.delete",
                "mailboxes.manage", "domains.manage", "mail_logs.view",
                "spam.manage", "quarantine.manage", "security.reports", "roles.manage",
            ],
        ),
        (
            "Administrator",
            "Access to most organization-level features, except changing owner roles or deleting the organization.",
            &[
                "users.view", "users.create", "users.edit", "users.deactivate",
                "mailboxes.manage", "domains.manage", "mail_logs.view",
                "spam.manage", "quarantine.manage", "security.reports",
            ],
        ),
        (
            "User Management Admin",
            "Privileges to manage organization users, groups, and mailboxes.",
            &["users.view", "users.create", "users.edit", "users.deactivate", "mailboxes.manage"],
        ),
        (
            "Spam Control Admin",
            "Privileges to manage anti-spam, anti-phishing, and quarantine settings.",
            &["spam.manage", "quarantine.manage", "mail_logs.view"],
        ),
        (
            "Helpdesk Admin",
            "Privileges to view audit logs, mail logs, blocked accounts, and email recovery.",
            &["users.view", "mail_logs.view", "security.reports"],
        ),
        (
            "Quarantine Admin",
            "Privileges to review, release, and delete quarantined messages.",
            &["quarantine.manage", "mail_logs.view"],
        ),
        (
            "Marketplace Developers",
            "Privileges to manage organization integrations and developer settings.",
            &["integrations.manage"],
        ),
        (
            "Standard Employee",
            "Standard employee mailbox, calendar, contacts, tasks, notes, and bookmarks access.",
            &["mail.use", "calendar.use", "contacts.use", "tasks.use", "notes.use"],
        ),
    ];

    for (name, desc, perms) in BUILTIN_ROLES {
        sqlx::query(
            r#"
            INSERT INTO org_roles (organization_id, name, description, permissions, is_builtin)
            VALUES ($1, $2, $3, $4, TRUE)
            ON CONFLICT (organization_id, name) DO NOTHING
            "#,
        )
        .bind(organization_id)
        .bind(name)
        .bind(desc)
        .bind(serde_json::json!(perms))
        .execute(pool)
        .await
        .map_err(AppError::internal)?;
    }

    sqlx::query_as::<_, OrgRbacRoleRow>(
        r#"
        SELECT r.id, r.organization_id, r.name, r.description, r.permissions, r.is_builtin,
               (SELECT COUNT(*) FROM org_role_assignments a WHERE a.role_id = r.id) AS assigned_count,
               r.created_at
        FROM org_roles r
        WHERE r.organization_id = $1
        ORDER BY r.is_builtin DESC, r.created_at ASC
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn list_role_assignments(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<OrgRoleAssignmentRow>> {
    sqlx::query_as::<_, OrgRoleAssignmentRow>(
        r#"
        SELECT a.id, a.organization_id, a.role_id, a.membership_id, m.user_id,
               u.full_name, u.email, a.created_at
        FROM org_role_assignments a
        JOIN organization_memberships m ON m.id = a.membership_id
        JOIN users u ON u.id = m.user_id
        WHERE a.organization_id = $1
        ORDER BY a.created_at DESC
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn assign_org_role_checked(
    pool: &PgPool,
    organization_id: Uuid,
    actor_role: simca_domain::OrgRole,
    role_id: Uuid,
    membership_id: Uuid,
    assigned_by: Uuid,
) -> DomainResult<OrgRoleAssignmentRow> {
    let role: Option<(String,)> =
        sqlx::query_as("SELECT name FROM org_roles WHERE id = $1 AND organization_id = $2")
            .bind(role_id)
            .bind(organization_id)
            .fetch_optional(pool)
            .await
            .map_err(AppError::internal)?;
    let role_name = role.ok_or(AppError::NotFound)?.0;

    if role_name == "Super Administrator" && actor_role != simca_domain::OrgRole::Owner {
        return Err(AppError::Forbidden);
    }

    let target_member: Option<(String,)> = sqlx::query_as(
        "SELECT role_type FROM organization_memberships WHERE id = $1 AND organization_id = $2",
    )
    .bind(membership_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;
    let target_role_type = target_member.ok_or(AppError::NotFound)?.0;

    if target_role_type == "owner" && actor_role != simca_domain::OrgRole::Owner {
        return Err(AppError::Forbidden);
    }

    assign_org_role(pool, organization_id, role_id, membership_id, assigned_by).await
}

pub async fn bulk_assign_org_role(
    pool: &PgPool,
    organization_id: Uuid,
    actor_role: simca_domain::OrgRole,
    role_id: Uuid,
    membership_ids: &[Uuid],
    assigned_by: Uuid,
) -> DomainResult<i64> {
    let mut updated = 0_i64;
    for mid in membership_ids {
        assign_org_role_checked(
            pool,
            organization_id,
            actor_role,
            role_id,
            *mid,
            assigned_by,
        )
        .await?;
        updated += 1;
    }
    Ok(updated)
}

pub async fn create_custom_org_role(
    pool: &PgPool,
    organization_id: Uuid,
    name: &str,
    description: &str,
    permissions: &[String],
) -> DomainResult<OrgRbacRoleRow> {
    let inserted: (Uuid,) = sqlx::query_as(
        r#"
        INSERT INTO org_roles (organization_id, name, description, permissions, is_builtin)
        VALUES ($1, $2, $3, $4, FALSE)
        RETURNING id
        "#,
    )
    .bind(organization_id)
    .bind(name.trim())
    .bind(description.trim())
    .bind(serde_json::json!(permissions))
    .fetch_one(pool)
    .await
    .map_err(|e| AppError::Conflict(format!("Unable to create role: {e}")))?;

    sqlx::query_as::<_, OrgRbacRoleRow>(
        r#"
        SELECT r.id, r.organization_id, r.name, r.description, r.permissions, r.is_builtin,
               0::bigint AS assigned_count, r.created_at
        FROM org_roles r WHERE r.id = $1
        "#,
    )
    .bind(inserted.0)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn update_custom_org_role(
    pool: &PgPool,
    organization_id: Uuid,
    role_id: Uuid,
    name: &str,
    description: &str,
    permissions: &[String],
) -> DomainResult<OrgRbacRoleRow> {
    let existing: Option<(bool,)> =
        sqlx::query_as("SELECT is_builtin FROM org_roles WHERE id = $1 AND organization_id = $2")
            .bind(role_id)
            .bind(organization_id)
            .fetch_optional(pool)
            .await
            .map_err(AppError::internal)?;
    let (is_builtin,) = existing.ok_or(AppError::NotFound)?;
    if is_builtin {
        return Err(AppError::Forbidden);
    }

    sqlx::query(
        r#"
        UPDATE org_roles
        SET name = $3, description = $4, permissions = $5
        WHERE id = $1 AND organization_id = $2
        "#,
    )
    .bind(role_id)
    .bind(organization_id)
    .bind(name.trim())
    .bind(description.trim())
    .bind(serde_json::json!(permissions))
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    sqlx::query_as::<_, OrgRbacRoleRow>(
        r#"
        SELECT r.id, r.organization_id, r.name, r.description, r.permissions, r.is_builtin,
               (SELECT COUNT(*) FROM org_role_assignments a WHERE a.role_id = r.id) AS assigned_count,
               r.created_at
        FROM org_roles r WHERE r.id = $1
        "#,
    )
    .bind(role_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_org_invitation(
    pool: &PgPool,
    organization_id: Uuid,
    email: &str,
    role_type: &str,
    invited_by: Uuid,
) -> DomainResult<InvitationRow> {
    let token_hash = format!("inv_{}", Uuid::new_v4().simple());
    sqlx::query_as::<_, InvitationRow>(
        r#"
        INSERT INTO organization_invitations (
            organization_id, email, role_type, token_hash, invited_by, expires_at
        )
        VALUES ($1, $2, $3, $4, $5, now() + interval '7 days')
        RETURNING id, organization_id, email, role_type, status, expires_at, created_at
        "#,
    )
    .bind(organization_id)
    .bind(email.trim().to_lowercase())
    .bind(role_type)
    .bind(token_hash)
    .bind(invited_by)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn resend_org_invitation(
    pool: &PgPool,
    organization_id: Uuid,
    invitation_id: Uuid,
) -> DomainResult<InvitationRow> {
    sqlx::query_as::<_, InvitationRow>(
        r#"
        UPDATE organization_invitations
        SET status = 'pending', expires_at = now() + interval '7 days'
        WHERE id = $1 AND organization_id = $2
        RETURNING id, organization_id, email, role_type, status, expires_at, created_at
        "#,
    )
    .bind(invitation_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct GroupMemberRow {
    pub membership_id: Uuid,
    pub full_name: String,
    pub email: String,
    pub role_type: String,
}

pub async fn update_distribution_group(
    pool: &PgPool,
    organization_id: Uuid,
    group_id: Uuid,
    name: &str,
    description: &str,
    delivery_policy: &str,
    status: &str,
) -> DomainResult<()> {
    let policy = match delivery_policy {
        "anyone" | "Everyone" => "anyone",
        _ => "internal_only",
    };
    let st = match status {
        "suspended" => "suspended",
        _ => "active",
    };
    let res = sqlx::query(
        r#"
        UPDATE distribution_groups
        SET name = $3, description = $4, delivery_policy = $5, status = $6, updated_at = now()
        WHERE id = $1 AND organization_id = $2
        "#,
    )
    .bind(group_id)
    .bind(organization_id)
    .bind(name.trim())
    .bind(description.trim())
    .bind(policy)
    .bind(st)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

pub async fn list_group_members(
    pool: &PgPool,
    organization_id: Uuid,
    group_id: Uuid,
) -> DomainResult<Vec<GroupMemberRow>> {
    sqlx::query_as::<_, GroupMemberRow>(
        r#"
        SELECT m.id AS membership_id, u.full_name, u.email, m.role_type
        FROM distribution_group_members gm
        JOIN organization_memberships m ON m.id = gm.membership_id
        JOIN users u ON u.id = m.user_id
        WHERE gm.organization_id = $1 AND gm.group_id = $2
        ORDER BY u.full_name ASC
        "#,
    )
    .bind(organization_id)
    .bind(group_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn add_group_member(
    pool: &PgPool,
    organization_id: Uuid,
    group_id: Uuid,
    membership_id: Uuid,
) -> DomainResult<()> {
    sqlx::query(
        r#"
        INSERT INTO distribution_group_members (organization_id, group_id, membership_id)
        VALUES ($1, $2, $3)
        ON CONFLICT (group_id, membership_id) DO NOTHING
        "#,
    )
    .bind(organization_id)
    .bind(group_id)
    .bind(membership_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    Ok(())
}

pub async fn remove_group_member(
    pool: &PgPool,
    organization_id: Uuid,
    group_id: Uuid,
    membership_id: Uuid,
) -> DomainResult<()> {
    sqlx::query(
        "DELETE FROM distribution_group_members WHERE organization_id = $1 AND group_id = $2 AND membership_id = $3",
    )
    .bind(organization_id)
    .bind(group_id)
    .bind(membership_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    Ok(())
}

pub async fn assign_org_role(
    pool: &PgPool,
    organization_id: Uuid,
    role_id: Uuid,
    membership_id: Uuid,
    assigned_by: Uuid,
) -> DomainResult<OrgRoleAssignmentRow> {
    let inserted: (Uuid,) = sqlx::query_as(
        r#"
        INSERT INTO org_role_assignments (organization_id, role_id, membership_id, assigned_by)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (organization_id, role_id, membership_id) DO UPDATE SET assigned_by = EXCLUDED.assigned_by
        RETURNING id
        "#,
    )
    .bind(organization_id)
    .bind(role_id)
    .bind(membership_id)
    .bind(assigned_by)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    sqlx::query_as::<_, OrgRoleAssignmentRow>(
        r#"
        SELECT a.id, a.organization_id, a.role_id, a.membership_id, m.user_id,
               u.full_name, u.email, a.created_at
        FROM org_role_assignments a
        JOIN organization_memberships m ON m.id = a.membership_id
        JOIN users u ON u.id = m.user_id
        WHERE a.id = $1
        "#,
    )
    .bind(inserted.0)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn remove_org_role_assignment(
    pool: &PgPool,
    organization_id: Uuid,
    assignment_id: Uuid,
) -> DomainResult<()> {
    sqlx::query("DELETE FROM org_role_assignments WHERE id = $1 AND organization_id = $2")
        .bind(assignment_id)
        .bind(organization_id)
        .execute(pool)
        .await
        .map_err(AppError::internal)?;
    Ok(())
}

pub async fn get_or_init_security_policy(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<OrgSecurityPolicyRow> {
    sqlx::query(
        "INSERT INTO org_security_policies (organization_id) VALUES ($1) ON CONFLICT (organization_id) DO NOTHING",
    )
    .bind(organization_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    sqlx::query_as::<_, OrgSecurityPolicyRow>(
        r#"
        SELECT organization_id, spam_action, allowed_senders, blocked_senders,
               phishing_protection, malware_scan, attachment_scan, updated_at
        FROM org_security_policies
        WHERE organization_id = $1
        "#,
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn update_security_policy(
    pool: &PgPool,
    organization_id: Uuid,
    spam_action: &str,
    allowed_senders: Vec<String>,
    blocked_senders: Vec<String>,
    phishing_protection: bool,
    malware_scan: bool,
    attachment_scan: bool,
) -> DomainResult<OrgSecurityPolicyRow> {
    if !matches!(spam_action, "quarantine" | "tag_subject" | "reject") {
        return Err(AppError::Validation("Invalid spam_action".to_string()));
    }

    sqlx::query_as::<_, OrgSecurityPolicyRow>(
        r#"
        INSERT INTO org_security_policies (
            organization_id, spam_action, allowed_senders, blocked_senders,
            phishing_protection, malware_scan, attachment_scan, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, now())
        ON CONFLICT (organization_id) DO UPDATE
        SET spam_action = EXCLUDED.spam_action,
            allowed_senders = EXCLUDED.allowed_senders,
            blocked_senders = EXCLUDED.blocked_senders,
            phishing_protection = EXCLUDED.phishing_protection,
            malware_scan = EXCLUDED.malware_scan,
            attachment_scan = EXCLUDED.attachment_scan,
            updated_at = now()
        RETURNING organization_id, spam_action, allowed_senders, blocked_senders,
                  phishing_protection, malware_scan, attachment_scan, updated_at
        "#,
    )
    .bind(organization_id)
    .bind(spam_action)
    .bind(serde_json::json!(allowed_senders))
    .bind(serde_json::json!(blocked_senders))
    .bind(phishing_protection)
    .bind(malware_scan)
    .bind(attachment_scan)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn list_quarantined_messages(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<QuarantinedMessageRow>> {
    sqlx::query_as::<_, QuarantinedMessageRow>(
        r#"
        SELECT id, organization_id, mailbox_id, sender_address, recipient_address,
               subject, reason, status, created_at
        FROM quarantined_messages
        WHERE organization_id = $1 AND status = 'quarantined'
        ORDER BY created_at DESC
        LIMIT 100
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn update_quarantine_status(
    pool: &PgPool,
    organization_id: Uuid,
    id: Uuid,
    next_status: &str,
) -> DomainResult<()> {
    sqlx::query(
        "UPDATE quarantined_messages SET status = $3, updated_at = now() WHERE id = $1 AND organization_id = $2",
    )
    .bind(id)
    .bind(organization_id)
    .bind(next_status)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;
    Ok(())
}

pub async fn list_dsr_requests(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<DataSubjectRequestRow>> {
    sqlx::query_as::<_, DataSubjectRequestRow>(
        r#"
        SELECT id, organization_id, request_type, requester_email, status,
               assigned_to_user_id, notes, created_at, updated_at
        FROM data_subject_requests
        WHERE organization_id = $1
        ORDER BY created_at DESC
        LIMIT 100
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_dsr_request(
    pool: &PgPool,
    organization_id: Uuid,
    request_type: &str,
    requester_email: &str,
    notes: &str,
) -> DomainResult<DataSubjectRequestRow> {
    if !matches!(request_type, "export" | "erasure" | "rectification") {
        return Err(AppError::Validation("Invalid DSR request_type".to_string()));
    }
    sqlx::query_as::<_, DataSubjectRequestRow>(
        r#"
        INSERT INTO data_subject_requests (organization_id, request_type, requester_email, notes)
        VALUES ($1, $2, $3, $4)
        RETURNING id, organization_id, request_type, requester_email, status,
                  assigned_to_user_id, notes, created_at, updated_at
        "#,
    )
    .bind(organization_id)
    .bind(request_type)
    .bind(requester_email.trim().to_lowercase())
    .bind(notes.trim())
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn get_security_overview(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<SecurityOverview> {
    let counts: (i64, i64, i64, i64) = sqlx::query_as(
        r#"
        SELECT
            COUNT(*),
            COUNT(*) FILTER (WHERE m.role_type IN ('owner', 'org_admin') AND m.status = 'active'),
            COUNT(*) FILTER (WHERE u.mfa_enabled = TRUE),
            COUNT(*) FILTER (WHERE m.status != 'active')
        FROM organization_memberships m
        JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = $1 AND u.deleted_at IS NULL
        "#,
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    let (quarantined_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM quarantined_messages WHERE organization_id = $1 AND status = 'quarantined'",
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    let (open_dsr_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM data_subject_requests WHERE organization_id = $1 AND status IN ('pending', 'in_progress')",
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(SecurityOverview {
        total_members: counts.0,
        active_admins: counts.1,
        mfa_enabled_count: counts.2,
        suspended_accounts_count: counts.3,
        quarantined_count,
        open_dsr_count,
    })
}
