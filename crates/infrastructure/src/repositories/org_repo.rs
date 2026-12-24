use chrono::{DateTime, Utc};
use serde::Serialize;
use simca_domain::{can_modify_target_membership, AppError, DomainResult, OrgRole};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

#[derive(Debug, Serialize, FromRow)]
pub struct OrganizationRow {
    pub id: Uuid,
    pub name: String,
    pub slug: String,
    pub status: String,
    pub pooled_storage_quota_bytes: i64,
    pub pooled_storage_used_bytes: i64,
    pub require_mfa: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OrgMemberRow {
    pub membership_id: Uuid,
    pub user_id: Uuid,
    pub email: String,
    pub full_name: String,
    pub role_type: String,
    pub status: String,
    pub joined_at: Option<DateTime<Utc>>,
    pub last_login_at: Option<DateTime<Utc>>,
    pub mfa_enabled: bool,
    pub department: String,
    pub designation: String,
    pub employee_id: String,
    pub location: String,
    pub contact_number: String,
    pub force_password_change: bool,
}

#[derive(Debug, Serialize, FromRow)]
pub struct AuditLogRow {
    pub id: Uuid,
    pub organization_id: Option<Uuid>,
    pub actor_user_id: Option<Uuid>,
    pub action: String,
    pub target_type: String,
    pub target_id: Option<String>,
    pub metadata: serde_json::Value,
    pub created_at: DateTime<Utc>,
}

pub async fn create_organization_with_owner(
    pool: &PgPool,
    name: &str,
    slug: &str,
    owner_user_id: Uuid,
) -> DomainResult<OrganizationRow> {
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    let org = sqlx::query_as::<_, OrganizationRow>(
        r#"
        INSERT INTO organizations (name, slug)
        VALUES ($1, $2)
        RETURNING id, name, slug, status, pooled_storage_quota_bytes,
                  pooled_storage_used_bytes, require_mfa, created_at
        "#,
    )
    .bind(name)
    .bind(slug)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("organization slug already exists".to_string())
        }
        _ => AppError::internal(e),
    })?;

    sqlx::query(
        r#"
        INSERT INTO organization_memberships (organization_id, user_id, role_type, status, joined_at)
        VALUES ($1, $2, 'owner', 'active', now())
        "#,
    )
    .bind(org.id)
    .bind(owner_user_id)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(org)
}

pub async fn get_organization(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<OrganizationRow> {
    sqlx::query_as::<_, OrganizationRow>(
        r#"
        SELECT id, name, slug, status, pooled_storage_quota_bytes,
               pooled_storage_used_bytes, require_mfa, created_at
        FROM organizations
        WHERE id = $1 AND deleted_at IS NULL
        "#,
    )
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)
}

pub async fn list_org_members(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<OrgMemberRow>> {
    sqlx::query_as::<_, OrgMemberRow>(
        r#"
        SELECT
            m.id AS membership_id,
            u.id AS user_id,
            u.email,
            u.full_name,
            m.role_type,
            m.status,
            m.joined_at,
            u.last_login_at,
            u.mfa_enabled,
            m.department,
            m.designation,
            m.employee_id,
            m.location,
            COALESCE(NULLIF(m.contact_number, ''), u.phone_number, '') AS contact_number,
            m.force_password_change
        FROM organization_memberships m
        JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = $1
          AND u.deleted_at IS NULL
        ORDER BY m.created_at ASC
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn update_member_role_or_status(
    pool: &PgPool,
    organization_id: Uuid,
    actor_role: OrgRole,
    membership_id: Uuid,
    new_role: Option<OrgRole>,
    new_status: Option<&str>,
) -> DomainResult<()> {
    let current: Option<(String,)> = sqlx::query_as(
        r#"
        SELECT role_type
        FROM organization_memberships
        WHERE id = $1 AND organization_id = $2
        "#,
    )
    .bind(membership_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (current_role_str,) = current.ok_or(AppError::NotFound)?;
    let target_role = OrgRole::from_db(&current_role_str).ok_or(AppError::Forbidden)?;

    if !can_modify_target_membership(actor_role, target_role, new_role) {
        return Err(AppError::Forbidden);
    }

    let role_to_set = new_role.map(|r| r.as_str().to_string());
    sqlx::query(
        r#"
        UPDATE organization_memberships
        SET role_type = COALESCE($1, role_type),
            status = COALESCE($2, status),
            updated_at = now()
        WHERE id = $3 AND organization_id = $4
        "#,
    )
    .bind(role_to_set)
    .bind(new_status)
    .bind(membership_id)
    .bind(organization_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(())
}

pub async fn list_org_audit_logs(
    pool: &PgPool,
    organization_id: Uuid,
    limit: i64,
) -> DomainResult<Vec<AuditLogRow>> {
    let capped = limit.clamp(1, 100);
    sqlx::query_as::<_, AuditLogRow>(
        r#"
        SELECT id, organization_id, actor_user_id, action, target_type, target_id, metadata, created_at
        FROM audit_logs
        WHERE organization_id = $1
        ORDER BY created_at DESC
        LIMIT $2
        "#,
    )
    .bind(organization_id)
    .bind(capped)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn list_all_organizations_super_admin(
    pool: &PgPool,
    limit: i64,
) -> DomainResult<Vec<OrganizationRow>> {
    let capped = limit.clamp(1, 100);
    sqlx::query_as::<_, OrganizationRow>(
        r#"
        SELECT id, name, slug, status, pooled_storage_quota_bytes,
               pooled_storage_used_bytes, require_mfa, created_at
        FROM organizations
        WHERE deleted_at IS NULL
        ORDER BY created_at DESC
        LIMIT $1
        "#,
    )
    .bind(capped)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

#[derive(Debug, Serialize)]
pub struct PagedMembersResult {
    pub items: Vec<OrgMemberRow>,
    pub total: i64,
    pub page: i64,
    pub per_page: i64,
    pub total_pages: i64,
}

pub async fn list_org_members_paged(
    pool: &PgPool,
    organization_id: Uuid,
    page: i64,
    per_page: i64,
    search: Option<&str>,
    filter: Option<&str>,
    sort_by: Option<&str>,
    sort_dir: Option<&str>,
) -> DomainResult<PagedMembersResult> {
    let safe_per_page = match per_page {
        10 | 25 | 50 | 100 => per_page,
        _ => 25,
    };
    let safe_page = page.max(1);
    let offset = (safe_page - 1) * safe_per_page;
    let search_pattern = search
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{}%", s.to_lowercase()));
    let filter_val = filter.unwrap_or("all");

    let (total,): (i64,) = sqlx::query_as(
        r#"
        SELECT COUNT(*)
        FROM organization_memberships m
        JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = $1
          AND u.deleted_at IS NULL
          AND (
            $2::text IS NULL
            OR LOWER(u.full_name) LIKE $2
            OR LOWER(u.email) LIKE $2
            OR LOWER(COALESCE(m.location, '')) LIKE $2
            OR LOWER(COALESCE(m.contact_number, '')) LIKE $2
          )
          AND (
            $3 = 'all'
            OR ($3 = 'super_admin' AND m.role_type = 'owner')
            OR ($3 = 'admins' AND m.role_type IN ('owner', 'org_admin'))
            OR ($3 = 'active' AND m.status = 'active')
            OR ($3 = 'suspended' AND m.status = 'suspended')
            OR ($3 = 'no_mailbox' AND NOT EXISTS (
                SELECT 1 FROM mailboxes mb WHERE mb.membership_id = m.id AND mb.deleted_at IS NULL
            ))
          )
        "#,
    )
    .bind(organization_id)
    .bind(search_pattern.as_deref())
    .bind(filter_val)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    let order_col = match sort_by.unwrap_or("created_at") {
        "name" => "LOWER(u.full_name)",
        "last_login" => "u.last_login_at",
        "location" => "LOWER(COALESCE(m.location, ''))",
        "status" => "m.status",
        _ => "m.created_at",
    };
    let order_dir = match sort_dir.unwrap_or("asc") {
        "desc" => "DESC NULLS LAST",
        _ => "ASC NULLS LAST",
    };
    let order_clause = format!("{order_col} {order_dir}");

    let query_sql = format!(
        r#"
        SELECT
            m.id AS membership_id,
            u.id AS user_id,
            u.email,
            u.full_name,
            m.role_type,
            m.status,
            m.joined_at,
            u.last_login_at,
            u.mfa_enabled,
            m.department,
            m.designation,
            m.employee_id,
            m.location,
            COALESCE(NULLIF(m.contact_number, ''), u.phone_number, '') AS contact_number,
            m.force_password_change
        FROM organization_memberships m
        JOIN users u ON u.id = m.user_id
        WHERE m.organization_id = $1
          AND u.deleted_at IS NULL
          AND (
            $2::text IS NULL
            OR LOWER(u.full_name) LIKE $2
            OR LOWER(u.email) LIKE $2
            OR LOWER(COALESCE(m.location, '')) LIKE $2
            OR LOWER(COALESCE(m.contact_number, '')) LIKE $2
          )
          AND (
            $3 = 'all'
            OR ($3 = 'super_admin' AND m.role_type = 'owner')
            OR ($3 = 'admins' AND m.role_type IN ('owner', 'org_admin'))
            OR ($3 = 'active' AND m.status = 'active')
            OR ($3 = 'suspended' AND m.status = 'suspended')
            OR ($3 = 'no_mailbox' AND NOT EXISTS (
                SELECT 1 FROM mailboxes mb WHERE mb.membership_id = m.id AND mb.deleted_at IS NULL
            ))
          )
        ORDER BY {order_clause}
        LIMIT $4 OFFSET $5
        "#,
    );

    let items = sqlx::query_as::<_, OrgMemberRow>(&query_sql)
        .bind(organization_id)
        .bind(search_pattern.as_deref())
        .bind(filter_val)
        .bind(safe_per_page)
        .bind(offset)
        .fetch_all(pool)
        .await
        .map_err(AppError::internal)?;

    let total_pages = ((total + safe_per_page - 1) / safe_per_page).max(1);
    Ok(PagedMembersResult {
        items,
        total,
        page: safe_page,
        per_page: safe_per_page,
        total_pages,
    })
}
