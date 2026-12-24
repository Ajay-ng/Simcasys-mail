use chrono::{DateTime, Utc};
use serde::Serialize;
use simca_domain::{AppError, AuthUser, DomainResult, PlatformContext, PlatformPermission};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

#[derive(Debug, Serialize, FromRow)]
pub struct PlatformRoleRow {
    pub id: Uuid,
    pub name: String,
    pub description: String,
    pub permissions: serde_json::Value,
    pub is_system: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct PlatformAdminAssignmentRow {
    pub id: Uuid,
    pub user_id: Uuid,
    pub email: String,
    pub full_name: String,
    pub platform_role_id: Uuid,
    pub role_name: String,
    pub permissions: serde_json::Value,
    pub status: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct PlatformMonitoringOverview {
    pub total_organizations: i64,
    pub active_organizations: i64,
    pub suspended_organizations: i64,
    pub total_users: i64,
    pub active_plans: i64,
    pub total_pooled_storage_quota_bytes: i64,
    pub total_pooled_storage_used_bytes: i64,
    pub total_audit_events: i64,
}

#[derive(Debug, FromRow)]
struct AssignmentLookup {
    role_name: String,
    permissions: serde_json::Value,
}

pub async fn resolve_platform_context(
    pool: &PgPool,
    user: &AuthUser,
) -> DomainResult<PlatformContext> {
    if user.is_super_admin {
        return Ok(PlatformContext {
            user_id: user.user_id,
            email: user.email.clone(),
            full_name: user.full_name.clone(),
            role_name: "Platform Owner".to_string(),
            permissions: PlatformPermission::all(),
        });
    }

    let assigned = sqlx::query_as::<_, AssignmentLookup>(
        r#"
        SELECT r.name AS role_name, r.permissions
        FROM platform_admin_assignments a
        JOIN platform_roles r ON r.id = a.platform_role_id
        WHERE a.user_id = $1 AND a.status = 'active'
        "#,
    )
    .bind(user.user_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::Forbidden)?;

    let permissions: Vec<PlatformPermission> =
        serde_json::from_value(assigned.permissions).unwrap_or_default();

    if permissions.is_empty() {
        return Err(AppError::Forbidden);
    }

    Ok(PlatformContext {
        user_id: user.user_id,
        email: user.email.clone(),
        full_name: user.full_name.clone(),
        role_name: assigned.role_name,
        permissions,
    })
}

pub async fn list_platform_roles(pool: &PgPool) -> DomainResult<Vec<PlatformRoleRow>> {
    sqlx::query_as::<_, PlatformRoleRow>(
        r#"
        SELECT id, name, description, permissions, is_system, created_at, updated_at
        FROM platform_roles
        ORDER BY is_system DESC, name ASC
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_platform_role(
    pool: &PgPool,
    name: &str,
    description: &str,
    permissions: &[PlatformPermission],
) -> DomainResult<PlatformRoleRow> {
    let perms_json = serde_json::to_value(permissions).map_err(AppError::internal)?;
    sqlx::query_as::<_, PlatformRoleRow>(
        r#"
        INSERT INTO platform_roles (name, description, permissions, is_system)
        VALUES ($1, $2, $3, FALSE)
        RETURNING id, name, description, permissions, is_system, created_at, updated_at
        "#,
    )
    .bind(name.trim())
    .bind(description.trim())
    .bind(perms_json)
    .fetch_one(pool)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("platform role name already exists".to_string())
        }
        _ => AppError::internal(e),
    })
}

pub async fn update_platform_role(
    pool: &PgPool,
    role_id: Uuid,
    name: Option<String>,
    description: Option<String>,
    permissions: Option<Vec<PlatformPermission>>,
) -> DomainResult<PlatformRoleRow> {
    let existing = sqlx::query_as::<_, PlatformRoleRow>(
        r#"
        SELECT id, name, description, permissions, is_system, created_at, updated_at
        FROM platform_roles
        WHERE id = $1
        "#,
    )
    .bind(role_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)?;

    if existing.is_system {
        return Err(AppError::Forbidden);
    }

    let perms_json = match permissions {
        Some(p) => serde_json::to_value(p).map_err(AppError::internal)?,
        None => existing.permissions,
    };

    sqlx::query_as::<_, PlatformRoleRow>(
        r#"
        UPDATE platform_roles
        SET name = $2, description = $3, permissions = $4, updated_at = now()
        WHERE id = $1
        RETURNING id, name, description, permissions, is_system, created_at, updated_at
        "#,
    )
    .bind(role_id)
    .bind(name.unwrap_or(existing.name))
    .bind(description.unwrap_or(existing.description))
    .bind(perms_json)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn delete_platform_role(pool: &PgPool, role_id: Uuid) -> DomainResult<()> {
    let res = sqlx::query(
        r#"
        DELETE FROM platform_roles
        WHERE id = $1 AND is_system = FALSE
        "#,
    )
    .bind(role_id)
    .execute(pool)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_foreign_key_violation() => AppError::Conflict(
            "cannot delete a role currently assigned to administrators".to_string(),
        ),
        _ => AppError::internal(e),
    })?;

    if res.rows_affected() == 0 {
        return Err(AppError::Forbidden);
    }
    Ok(())
}

pub async fn list_platform_assignments(
    pool: &PgPool,
) -> DomainResult<Vec<PlatformAdminAssignmentRow>> {
    sqlx::query_as::<_, PlatformAdminAssignmentRow>(
        r#"
        SELECT
            a.id,
            a.user_id,
            u.email,
            u.full_name,
            a.platform_role_id,
            r.name AS role_name,
            r.permissions,
            a.status,
            a.created_at
        FROM platform_admin_assignments a
        JOIN users u ON u.id = a.user_id
        JOIN platform_roles r ON r.id = a.platform_role_id
        WHERE u.deleted_at IS NULL
        ORDER BY a.created_at DESC
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn assign_platform_role_by_email(
    pool: &PgPool,
    email: &str,
    platform_role_id: Uuid,
    assigned_by_user_id: Uuid,
) -> DomainResult<PlatformAdminAssignmentRow> {
    let user_row: Option<(Uuid,)> = sqlx::query_as(
        r#"
        SELECT id FROM users
        WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL
        "#,
    )
    .bind(email.trim())
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (user_id,) = user_row.ok_or(AppError::NotFound)?;

    sqlx::query(
        r#"
        INSERT INTO platform_admin_assignments (user_id, platform_role_id, assigned_by_user_id, status)
        VALUES ($1, $2, $3, 'active')
        ON CONFLICT (user_id) DO UPDATE
        SET platform_role_id = EXCLUDED.platform_role_id,
            assigned_by_user_id = EXCLUDED.assigned_by_user_id,
            status = 'active',
            updated_at = now()
        "#,
    )
    .bind(user_id)
    .bind(platform_role_id)
    .bind(assigned_by_user_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    sqlx::query_as::<_, PlatformAdminAssignmentRow>(
        r#"
        SELECT
            a.id,
            a.user_id,
            u.email,
            u.full_name,
            a.platform_role_id,
            r.name AS role_name,
            r.permissions,
            a.status,
            a.created_at
        FROM platform_admin_assignments a
        JOIN users u ON u.id = a.user_id
        JOIN platform_roles r ON r.id = a.platform_role_id
        WHERE a.user_id = $1
        "#,
    )
    .bind(user_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn revoke_platform_assignment(pool: &PgPool, assignment_id: Uuid) -> DomainResult<()> {
    let res = sqlx::query("DELETE FROM platform_admin_assignments WHERE id = $1")
        .bind(assignment_id)
        .execute(pool)
        .await
        .map_err(AppError::internal)?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

pub async fn get_platform_monitoring_overview(
    pool: &PgPool,
) -> DomainResult<PlatformMonitoringOverview> {
    sqlx::query_as::<_, PlatformMonitoringOverview>(
        r#"
        SELECT
            (SELECT COUNT(*) FROM organizations WHERE deleted_at IS NULL) AS total_organizations,
            (SELECT COUNT(*) FROM organizations WHERE deleted_at IS NULL AND status = 'active') AS active_organizations,
            (SELECT COUNT(*) FROM organizations WHERE deleted_at IS NULL AND status = 'suspended') AS suspended_organizations,
            (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL) AS total_users,
            (SELECT COUNT(*) FROM subscription_plans WHERE is_active = TRUE) AS active_plans,
            COALESCE((SELECT SUM(pooled_storage_quota_bytes)::bigint FROM organizations WHERE deleted_at IS NULL), 0) AS total_pooled_storage_quota_bytes,
            COALESCE((SELECT SUM(pooled_storage_used_bytes)::bigint FROM organizations WHERE deleted_at IS NULL), 0) AS total_pooled_storage_used_bytes,
            (SELECT COUNT(*) FROM audit_logs) AS total_audit_events
        "#,
    )
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn update_organization_status(
    pool: &PgPool,
    organization_id: Uuid,
    status: &str,
) -> DomainResult<()> {
    let res = sqlx::query(
        r#"
        UPDATE organizations
        SET status = $2, updated_at = now()
        WHERE id = $1 AND deleted_at IS NULL
        "#,
    )
    .bind(organization_id)
    .bind(status)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(())
}

pub async fn list_global_audit_logs(
    pool: &PgPool,
    limit: i64,
) -> DomainResult<Vec<crate::repositories::org_repo::AuditLogRow>> {
    let capped = limit.clamp(1, 100);
    sqlx::query_as::<_, crate::repositories::org_repo::AuditLogRow>(
        r#"
        SELECT id, organization_id, actor_user_id, action, target_type, target_id, metadata, created_at
        FROM audit_logs
        ORDER BY created_at DESC
        LIMIT $1
        "#,
    )
    .bind(capped)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}
