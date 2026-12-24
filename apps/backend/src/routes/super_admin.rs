use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;
use simca_domain::{AppError, PlatformContext, PlatformPermission};
use simca_infrastructure::repositories::{auth_repo, org_repo, plan_repo, super_admin_repo};
use uuid::Uuid;

use crate::{
    error::ApiError, extractors::SuperAdminExtractor,
    routes::public::invalidate_public_plans_cache, state::AppState,
};

#[derive(Debug, Deserialize)]
pub struct ListOrgsQuery {
    pub limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateOrgStatusRequest {
    pub status: String,
}

#[derive(Debug, Deserialize)]
pub struct CreatePlatformRoleRequest {
    pub name: String,
    pub description: String,
    pub permissions: Vec<PlatformPermission>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePlatformRoleRequest {
    pub name: Option<String>,
    pub description: Option<String>,
    pub permissions: Option<Vec<PlatformPermission>>,
}

#[derive(Debug, Deserialize)]
pub struct AssignPlatformRoleRequest {
    pub email: String,
    pub platform_role_id: Uuid,
}

fn require_perm(ctx: &PlatformContext, perm: PlatformPermission) -> Result<(), ApiError> {
    if !ctx.has(perm) {
        return Err(ApiError(AppError::Forbidden));
    }
    Ok(())
}

pub async fn get_admin_me(SuperAdminExtractor(ctx): SuperAdminExtractor) -> Json<PlatformContext> {
    Json(ctx)
}

pub async fn get_overview(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
) -> Result<Json<super_admin_repo::PlatformMonitoringOverview>, ApiError> {
    require_perm(&ctx, PlatformPermission::PlatformDashboardView)?;
    let overview = super_admin_repo::get_platform_monitoring_overview(&state.db).await?;
    Ok(Json(overview))
}

pub async fn list_organizations(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Query(q): Query<ListOrgsQuery>,
) -> Result<Json<Vec<org_repo::OrganizationRow>>, ApiError> {
    if !ctx.has(PlatformPermission::OrganizationsManage)
        && !ctx.has(PlatformPermission::PlatformDashboardView)
    {
        return Err(ApiError(AppError::Forbidden));
    }
    let orgs =
        org_repo::list_all_organizations_super_admin(&state.db, q.limit.unwrap_or(50)).await?;
    Ok(Json(orgs))
}

pub async fn update_organization_status(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Path(organization_id): Path<Uuid>,
    Json(payload): Json<UpdateOrgStatusRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    require_perm(&ctx, PlatformPermission::OrganizationsManage)?;
    if !matches!(
        payload.status.as_str(),
        "active" | "grace_period" | "restricted" | "suspended"
    ) {
        return Err(ApiError(AppError::Validation(
            "invalid organization status".to_string(),
        )));
    }

    super_admin_repo::update_organization_status(&state.db, organization_id, &payload.status)
        .await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(organization_id),
        Some(ctx.user_id),
        "super_admin.organization_status_updated",
        "organization",
        Some(&organization_id.to_string()),
        serde_json::json!({ "status": payload.status, "actor_role": ctx.role_name }),
        None,
    )
    .await?;

    Ok(Json(
        serde_json::json!({ "updated": true, "status": payload.status }),
    ))
}

pub async fn list_plans(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
) -> Result<Json<Vec<plan_repo::SubscriptionPlanRow>>, ApiError> {
    if !ctx.has(PlatformPermission::PlansManage)
        && !ctx.has(PlatformPermission::StorageConfigure)
        && !ctx.has(PlatformPermission::SubscriptionsManage)
    {
        return Err(ApiError(AppError::Forbidden));
    }
    let plans = plan_repo::list_all_plans(&state.db).await?;
    Ok(Json(plans))
}

pub async fn create_plan(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Json(payload): Json<plan_repo::CreatePlanInput>,
) -> Result<(StatusCode, Json<plan_repo::SubscriptionPlanRow>), ApiError> {
    require_perm(&ctx, PlatformPermission::PlansManage)?;
    let plan = plan_repo::create_plan(&state.db, payload).await?;
    invalidate_public_plans_cache(&state, plan.version).await;

    auth_repo::record_audit_log(
        &state.db,
        None,
        Some(ctx.user_id),
        "super_admin.plan_created",
        "subscription_plan",
        Some(&plan.id.to_string()),
        serde_json::json!({ "code": plan.code, "name": plan.name }),
        None,
    )
    .await?;

    Ok((StatusCode::CREATED, Json(plan)))
}

pub async fn update_plan(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Path(plan_id): Path<Uuid>,
    Json(payload): Json<plan_repo::UpdatePlanInput>,
) -> Result<Json<plan_repo::SubscriptionPlanRow>, ApiError> {
    if !ctx.has(PlatformPermission::PlansManage) && !ctx.has(PlatformPermission::StorageConfigure) {
        return Err(ApiError(AppError::Forbidden));
    }

    let plan = plan_repo::update_plan(&state.db, plan_id, payload).await?;
    invalidate_public_plans_cache(&state, plan.version).await;

    auth_repo::record_audit_log(
        &state.db,
        None,
        Some(ctx.user_id),
        "super_admin.plan_updated",
        "subscription_plan",
        Some(&plan.id.to_string()),
        serde_json::json!({
            "code": plan.code,
            "version": plan.version,
            "pooled_storage_bytes": plan.pooled_storage_bytes,
            "per_mailbox_storage_bytes": plan.per_mailbox_storage_bytes,
            "monthly_price_cents": plan.monthly_price_cents
        }),
        None,
    )
    .await?;

    Ok(Json(plan))
}

pub async fn list_platform_roles(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
) -> Result<Json<Vec<super_admin_repo::PlatformRoleRow>>, ApiError> {
    require_perm(&ctx, PlatformPermission::PlatformRolesManage)?;
    let roles = super_admin_repo::list_platform_roles(&state.db).await?;
    Ok(Json(roles))
}

pub async fn create_platform_role(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Json(payload): Json<CreatePlatformRoleRequest>,
) -> Result<(StatusCode, Json<super_admin_repo::PlatformRoleRow>), ApiError> {
    require_perm(&ctx, PlatformPermission::PlatformRolesManage)?;
    if payload.name.trim().len() < 2 {
        return Err(ApiError(AppError::Validation(
            "role name is too short".to_string(),
        )));
    }
    if payload.permissions.is_empty() {
        return Err(ApiError(AppError::Validation(
            "select at least one monitoring or admin permission".to_string(),
        )));
    }

    let role = super_admin_repo::create_platform_role(
        &state.db,
        &payload.name,
        &payload.description,
        &payload.permissions,
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        None,
        Some(ctx.user_id),
        "super_admin.platform_role_created",
        "platform_role",
        Some(&role.id.to_string()),
        serde_json::json!({ "name": role.name, "permissions": role.permissions }),
        None,
    )
    .await?;

    Ok((StatusCode::CREATED, Json(role)))
}

pub async fn update_platform_role(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Path(role_id): Path<Uuid>,
    Json(payload): Json<UpdatePlatformRoleRequest>,
) -> Result<Json<super_admin_repo::PlatformRoleRow>, ApiError> {
    require_perm(&ctx, PlatformPermission::PlatformRolesManage)?;
    let role = super_admin_repo::update_platform_role(
        &state.db,
        role_id,
        payload.name,
        payload.description,
        payload.permissions,
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        None,
        Some(ctx.user_id),
        "super_admin.platform_role_updated",
        "platform_role",
        Some(&role.id.to_string()),
        serde_json::json!({ "name": role.name }),
        None,
    )
    .await?;

    Ok(Json(role))
}

pub async fn delete_platform_role(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Path(role_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    require_perm(&ctx, PlatformPermission::PlatformRolesManage)?;
    super_admin_repo::delete_platform_role(&state.db, role_id).await?;

    auth_repo::record_audit_log(
        &state.db,
        None,
        Some(ctx.user_id),
        "super_admin.platform_role_deleted",
        "platform_role",
        Some(&role_id.to_string()),
        serde_json::json!({}),
        None,
    )
    .await?;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_role_assignments(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
) -> Result<Json<Vec<super_admin_repo::PlatformAdminAssignmentRow>>, ApiError> {
    require_perm(&ctx, PlatformPermission::PlatformRolesManage)?;
    let rows = super_admin_repo::list_platform_assignments(&state.db).await?;
    Ok(Json(rows))
}

pub async fn assign_role(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Json(payload): Json<AssignPlatformRoleRequest>,
) -> Result<
    (
        StatusCode,
        Json<super_admin_repo::PlatformAdminAssignmentRow>,
    ),
    ApiError,
> {
    require_perm(&ctx, PlatformPermission::PlatformRolesManage)?;
    let row = super_admin_repo::assign_platform_role_by_email(
        &state.db,
        &payload.email,
        payload.platform_role_id,
        ctx.user_id,
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        None,
        Some(ctx.user_id),
        "super_admin.platform_role_assigned",
        "platform_admin_assignment",
        Some(&row.id.to_string()),
        serde_json::json!({ "email": row.email, "role_name": row.role_name }),
        None,
    )
    .await?;

    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn revoke_role_assignment(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Path(assignment_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    require_perm(&ctx, PlatformPermission::PlatformRolesManage)?;
    super_admin_repo::revoke_platform_assignment(&state.db, assignment_id).await?;

    auth_repo::record_audit_log(
        &state.db,
        None,
        Some(ctx.user_id),
        "super_admin.platform_role_revoked",
        "platform_admin_assignment",
        Some(&assignment_id.to_string()),
        serde_json::json!({}),
        None,
    )
    .await?;

    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_audit_logs(
    State(state): State<AppState>,
    SuperAdminExtractor(ctx): SuperAdminExtractor,
    Query(q): Query<ListOrgsQuery>,
) -> Result<Json<Vec<org_repo::AuditLogRow>>, ApiError> {
    require_perm(&ctx, PlatformPermission::AuditLogsView)?;
    let logs = super_admin_repo::list_global_audit_logs(&state.db, q.limit.unwrap_or(50)).await?;
    Ok(Json(logs))
}
