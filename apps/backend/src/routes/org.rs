use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;
use simca_domain::{AppError, OrgRole};
use simca_infrastructure::repositories::{
    admin_console_repo, auth_repo, domain_repo, mail_repo, org_repo, plan_repo, provisioning_repo,
};
use uuid::Uuid;

use crate::{error::ApiError, extractors::OrgAdminExtractor, state::AppState};

#[derive(Debug, Deserialize)]
pub struct UpdateMemberRequest {
    pub role_type: Option<OrgRole>,
    pub status: Option<String>,
    pub full_name: Option<String>,
    pub department: Option<String>,
    pub designation: Option<String>,
    pub employee_id: Option<String>,
    pub location: Option<String>,
    pub contact_number: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AuditQuery {
    pub limit: Option<i64>,
}

pub async fn get_profile(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<org_repo::OrganizationRow>, ApiError> {
    let org = org_repo::get_organization(&state.db, ctx.organization_id).await?;
    Ok(Json(org))
}

pub async fn list_members(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<org_repo::OrgMemberRow>>, ApiError> {
    let members = org_repo::list_org_members(&state.db, ctx.organization_id).await?;
    Ok(Json(members))
}

pub async fn update_member(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(membership_id): Path<Uuid>,
    Json(payload): Json<UpdateMemberRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    if let Some(ref st) = payload.status {
        if !matches!(st.as_str(), "active" | "suspended") {
            return Err(ApiError(AppError::Validation("invalid status".to_string())));
        }
    }

    if payload.role_type.is_some() || payload.status.is_some() {
        org_repo::update_member_role_or_status(
            &state.db,
            ctx.organization_id,
            ctx.role,
            membership_id,
            payload.role_type,
            payload.status.as_deref(),
        )
        .await?;
    }

    if payload.full_name.is_some()
        || payload.department.is_some()
        || payload.designation.is_some()
        || payload.employee_id.is_some()
        || payload.location.is_some()
        || payload.contact_number.is_some()
    {
        admin_console_repo::update_member_profile(
            &state.db,
            ctx.organization_id,
            membership_id,
            admin_console_repo::UpdateMemberProfileInput {
                full_name: payload.full_name,
                department: payload.department,
                designation: payload.designation,
                employee_id: payload.employee_id,
                location: payload.location,
                contact_number: payload.contact_number,
            },
        )
        .await?;
    }

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.member_updated",
        "organization_membership",
        Some(&membership_id.to_string()),
        serde_json::json!({ "role": payload.role_type, "status": payload.status }),
        None,
    )
    .await?;

    Ok(Json(serde_json::json!({ "updated": true })))
}

pub async fn list_audit_logs(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Query(q): Query<AuditQuery>,
) -> Result<Json<Vec<org_repo::AuditLogRow>>, ApiError> {
    let logs = org_repo::list_org_audit_logs(&state.db, ctx.organization_id, q.limit.unwrap_or(50))
        .await?;
    Ok(Json(logs))
}

pub async fn get_subscription(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<plan_repo::OrgSubscriptionSummary>, ApiError> {
    let sub = plan_repo::get_or_provision_org_subscription(&state.db, ctx.organization_id).await?;
    Ok(Json(sub))
}

pub async fn get_onboarding(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<serde_json::Value>, ApiError> {
    let (progress, eligibility) = tokio::try_join!(
        domain_repo::get_or_init_onboarding(&state.db, ctx.organization_id),
        domain_repo::evaluate_provisioning_eligibility(&state.db, ctx.organization_id),
    )?;
    Ok(Json(serde_json::json!({
        "progress": progress,
        "eligibility": eligibility,
    })))
}

#[derive(Debug, Deserialize)]
pub struct AddDomainRequest {
    pub domain_name: String,
    pub is_primary: Option<bool>,
}

pub async fn list_domains(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<domain_repo::DomainRow>>, ApiError> {
    let rows = domain_repo::list_org_domains(&state.db, ctx.organization_id).await?;
    Ok(Json(rows))
}

pub async fn add_domain(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<AddDomainRequest>,
) -> Result<(StatusCode, Json<domain_repo::AddDomainResult>), ApiError> {
    let res = domain_repo::add_custom_domain(
        &state.db,
        ctx.organization_id,
        &payload.domain_name,
        payload.is_primary.unwrap_or(false),
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.domain_added",
        "domain",
        Some(&res.domain.id.to_string()),
        serde_json::json!({ "domain_name": res.domain.domain_name }),
        None,
    )
    .await?;

    Ok((StatusCode::CREATED, Json(res)))
}

#[derive(Debug, Deserialize)]
pub struct VerifyTxtRequest {
    pub token: Option<String>,
}

pub async fn verify_domain_txt(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(domain_id): Path<Uuid>,
    payload: Option<Json<VerifyTxtRequest>>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let token = payload.and_then(|p| p.0.token);
    let (domain, lookup) =
        domain_repo::verify_domain_txt(&state.db, ctx.organization_id, domain_id, token.as_deref())
            .await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.domain_txt_checked",
        "domain",
        Some(&domain.id.to_string()),
        serde_json::json!({ "verified": domain.ownership_verified_at.is_some() }),
        None,
    )
    .await?;

    Ok(Json(
        serde_json::json!({ "domain": domain, "lookup": lookup }),
    ))
}

pub async fn check_domain_dns(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(domain_id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let domain =
        domain_repo::check_domain_dns_readiness(&state.db, ctx.organization_id, domain_id).await?;
    let eligibility =
        domain_repo::evaluate_provisioning_eligibility(&state.db, ctx.organization_id).await?;
    Ok(Json(
        serde_json::json!({ "domain": domain, "eligibility": eligibility }),
    ))
}

#[derive(Debug, Deserialize)]
pub struct CreateEmployeeRequest {
    pub email: String,
    pub full_name: String,
    pub role: Option<OrgRole>,
    pub role_id: Option<Uuid>,
    pub initial_password: Option<String>,
}

pub async fn create_employee(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<CreateEmployeeRequest>,
) -> Result<(StatusCode, Json<provisioning_repo::CreatedEmployeeResult>), ApiError> {
    let res = provisioning_repo::create_employee(
        &state.db,
        ctx.organization_id,
        ctx.user_id,
        provisioning_repo::CreateEmployeeInput {
            email: payload.email,
            full_name: payload.full_name,
            role: payload.role.unwrap_or(OrgRole::Employee),
            initial_password: payload.initial_password,
        },
    )
    .await?;

    if let Some(role_id) = payload.role_id {
        let _ = admin_console_repo::assign_org_role_checked(
            &state.db,
            ctx.organization_id,
            ctx.role,
            role_id,
            res.membership_id,
            ctx.user_id,
        )
        .await?;
    }

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.employee_created",
        "organization_membership",
        Some(&res.membership_id.to_string()),
        serde_json::json!({ "email": res.email }),
        None,
    )
    .await?;

    Ok((StatusCode::CREATED, Json(res)))
}

#[derive(Debug, Deserialize)]
pub struct BulkCsvEmployeesRequest {
    pub csv: String,
}

pub async fn bulk_csv_employees(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<BulkCsvEmployeesRequest>,
) -> Result<Json<Vec<provisioning_repo::CsvBulkRowResult>>, ApiError> {
    let mut results = Vec::new();
    for (idx, line) in payload.csv.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || (idx == 0 && trimmed.to_lowercase().starts_with("email,")) {
            continue;
        }
        let cols: Vec<&str> = trimmed.split(',').map(|c| c.trim()).collect();
        let email = cols.first().copied().unwrap_or_default().to_string();
        let full_name = cols.get(1).copied().unwrap_or_default().to_string();
        let role = match cols
            .get(2)
            .copied()
            .unwrap_or("employee")
            .to_lowercase()
            .as_str()
        {
            "org_admin" => OrgRole::OrgAdmin,
            _ => OrgRole::Employee,
        };

        if email.is_empty() || full_name.is_empty() {
            results.push(provisioning_repo::CsvBulkRowResult {
                row_number: idx + 1,
                email,
                status: "error".to_string(),
                error: Some("Missing email or full_name".to_string()),
                activation_token: None,
            });
            continue;
        }

        match provisioning_repo::create_employee(
            &state.db,
            ctx.organization_id,
            ctx.user_id,
            provisioning_repo::CreateEmployeeInput {
                email: email.clone(),
                full_name,
                role,
                initial_password: None,
            },
        )
        .await
        {
            Ok(created) => results.push(provisioning_repo::CsvBulkRowResult {
                row_number: idx + 1,
                email: created.email,
                status: "created".to_string(),
                error: None,
                activation_token: created.activation_token,
            }),
            Err(err) => results.push(provisioning_repo::CsvBulkRowResult {
                row_number: idx + 1,
                email,
                status: "error".to_string(),
                error: Some(err.to_string()),
                activation_token: None,
            }),
        }
    }

    Ok(Json(results))
}

#[derive(Debug, Deserialize)]
pub struct ProvisionMailboxRequest {
    pub domain_id: Uuid,
    pub membership_id: Option<Uuid>,
    pub mailbox_type: String,
    pub local_part: String,
    pub display_name: Option<String>,
}

pub async fn list_mailboxes(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<provisioning_repo::MailboxRow>>, ApiError> {
    let rows = provisioning_repo::list_mailboxes(&state.db, ctx.organization_id).await?;
    Ok(Json(rows))
}

pub async fn provision_mailbox(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<ProvisionMailboxRequest>,
) -> Result<(StatusCode, Json<provisioning_repo::MailboxRow>), ApiError> {
    let row = provisioning_repo::provision_mailbox(
        &state.db,
        ctx.organization_id,
        payload.domain_id,
        payload.membership_id,
        &payload.mailbox_type,
        &payload.local_part,
        payload.display_name.as_deref().unwrap_or(""),
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.mailbox_provisioned",
        "mailbox",
        Some(&row.id.to_string()),
        serde_json::json!({ "email_address": row.email_address, "type": row.mailbox_type }),
        None,
    )
    .await?;

    Ok((StatusCode::CREATED, Json(row)))
}

#[derive(Debug, Deserialize)]
pub struct CreateAliasRequest {
    pub domain_id: Uuid,
    pub target_mailbox_id: Uuid,
    pub local_part: String,
}

pub async fn list_aliases(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<provisioning_repo::AliasRow>>, ApiError> {
    let rows = provisioning_repo::list_aliases(&state.db, ctx.organization_id).await?;
    Ok(Json(rows))
}

pub async fn create_alias(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<CreateAliasRequest>,
) -> Result<(StatusCode, Json<provisioning_repo::AliasRow>), ApiError> {
    let row = provisioning_repo::create_alias(
        &state.db,
        ctx.organization_id,
        payload.domain_id,
        payload.target_mailbox_id,
        &payload.local_part,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

#[derive(Debug, Deserialize)]
pub struct CreateGroupRequest {
    pub domain_id: Uuid,
    pub local_part: String,
    pub name: String,
    pub description: Option<String>,
}

pub async fn list_groups(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<provisioning_repo::DistributionGroupRow>>, ApiError> {
    let rows = provisioning_repo::list_distribution_groups(&state.db, ctx.organization_id).await?;
    Ok(Json(rows))
}

pub async fn create_group(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<CreateGroupRequest>,
) -> Result<(StatusCode, Json<provisioning_repo::DistributionGroupRow>), ApiError> {
    let row = provisioning_repo::create_distribution_group(
        &state.db,
        ctx.organization_id,
        payload.domain_id,
        &payload.local_part,
        &payload.name,
        payload.description.as_deref().unwrap_or(""),
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

#[derive(Debug, Deserialize)]
pub struct CreateAppPasswordRequest {
    pub label: String,
}

pub async fn create_app_password(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(mailbox_id): Path<Uuid>,
    Json(payload): Json<CreateAppPasswordRequest>,
) -> Result<(StatusCode, Json<serde_json::Value>), ApiError> {
    let (row, raw_secret) = provisioning_repo::create_imap_app_password(
        &state.db,
        ctx.organization_id,
        mailbox_id,
        &payload.label,
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.imap_app_password_created",
        "imap_app_password",
        Some(&row.id.to_string()),
        serde_json::json!({ "mailbox_id": mailbox_id, "label": row.label }),
        None,
    )
    .await?;

    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({ "credential": row, "app_password": raw_secret })),
    ))
}

#[derive(Debug, Deserialize)]
pub struct SkipStepRequest {
    pub step: String,
}

pub async fn skip_onboarding_step(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<SkipStepRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let progress =
        domain_repo::skip_optional_onboarding_step(&state.db, ctx.organization_id, &payload.step)
            .await?;
    let eligibility =
        domain_repo::evaluate_provisioning_eligibility(&state.db, ctx.organization_id).await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.onboarding_step_skipped",
        "organization_onboarding_progress",
        Some(&ctx.organization_id.to_string()),
        serde_json::json!({ "step": payload.step }),
        None,
    )
    .await?;

    Ok(Json(
        serde_json::json!({ "progress": progress, "eligibility": eligibility }),
    ))
}

pub async fn complete_onboarding_flow(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<serde_json::Value>, ApiError> {
    let progress = domain_repo::complete_onboarding(&state.db, ctx.organization_id).await?;
    let eligibility =
        domain_repo::evaluate_provisioning_eligibility(&state.db, ctx.organization_id).await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.onboarding_completed",
        "organization_onboarding_progress",
        Some(&ctx.organization_id.to_string()),
        serde_json::json!({}),
        None,
    )
    .await?;

    Ok(Json(
        serde_json::json!({ "progress": progress, "eligibility": eligibility }),
    ))
}

pub async fn get_email_access_settings(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<serde_json::Value>, ApiError> {
    let eligibility =
        domain_repo::evaluate_provisioning_eligibility(&state.db, ctx.organization_id).await?;
    Ok(Json(serde_json::json!({
        "ready": eligibility.provisioning_enabled,
        "webmail_url": "http://localhost:3000/user",
        "imap": {
            "host": "mail.simcamail.local",
            "port": 993,
            "security": "SSL/TLS",
            "auth": "App Password (IMAP)"
        },
        "smtp": {
            "host": "mail.simcamail.local",
            "port": 587,
            "security": "STARTTLS",
            "auth": "App Password (SMTP)"
        }
    })))
}

pub async fn list_migrations(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<provisioning_repo::MigrationJobRow>>, ApiError> {
    let rows = provisioning_repo::list_migration_jobs(&state.db, ctx.organization_id).await?;
    Ok(Json(rows))
}

#[derive(Debug, Deserialize)]
pub struct CreateMigrationRequest {
    pub provider: String,
    pub source_host: String,
    pub source_port: Option<i32>,
    pub source_email: String,
    pub source_secret: String,
}

pub async fn create_migration(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<CreateMigrationRequest>,
) -> Result<(StatusCode, Json<provisioning_repo::MigrationJobRow>), ApiError> {
    let job = provisioning_repo::create_migration_job(
        &state.db,
        ctx.organization_id,
        ctx.user_id,
        &payload.provider,
        &payload.source_host,
        payload.source_port.unwrap_or(993),
        &payload.source_email,
        &payload.source_secret,
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.migration_job_created",
        "migration_job",
        Some(&job.id.to_string()),
        serde_json::json!({ "provider": job.provider, "source_email": job.source_email }),
        None,
    )
    .await?;

    Ok((StatusCode::CREATED, Json(job)))
}

pub async fn delete_group(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(group_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    provisioning_repo::delete_distribution_group(&state.db, ctx.organization_id, group_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_mail_operations(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Query(q): Query<AuditQuery>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let (health, logs) = tokio::try_join!(
        mail_repo::get_org_mail_health(&state.db, ctx.organization_id),
        mail_repo::list_org_delivery_logs(&state.db, ctx.organization_id, q.limit.unwrap_or(50)),
    )?;
    Ok(Json(serde_json::json!({
        "health": health,
        "logs": logs,
    })))
}

#[derive(Debug, Deserialize)]
pub struct ResetMemberPasswordRequest {
    pub new_password: String,
    pub force_password_change: Option<bool>,
}

pub async fn reset_member_password(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(membership_id): Path<Uuid>,
    Json(payload): Json<ResetMemberPasswordRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    admin_console_repo::reset_member_password(
        &state.db,
        ctx.organization_id,
        ctx.role,
        membership_id,
        &payload.new_password,
        payload.force_password_change.unwrap_or(true),
    )
    .await?;
    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.member_password_reset",
        "organization_membership",
        Some(&membership_id.to_string()),
        serde_json::json!({ "force_password_change": payload.force_password_change.unwrap_or(true) }),
        None,
    )
    .await?;
    Ok(Json(serde_json::json!({ "updated": true })))
}

#[derive(Debug, Deserialize)]
pub struct SetTfaRequest {
    pub enabled: bool,
}

pub async fn set_member_tfa(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(membership_id): Path<Uuid>,
    Json(payload): Json<SetTfaRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    admin_console_repo::set_member_tfa_status(
        &state.db,
        ctx.organization_id,
        ctx.role,
        membership_id,
        payload.enabled,
    )
    .await?;
    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.member_tfa_updated",
        "organization_membership",
        Some(&membership_id.to_string()),
        serde_json::json!({ "mfa_enabled": payload.enabled }),
        None,
    )
    .await?;
    Ok(Json(
        serde_json::json!({ "updated": true, "mfa_enabled": payload.enabled }),
    ))
}

pub async fn list_mailbox_signatures(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(mailbox_id): Path<Uuid>,
) -> Result<Json<Vec<admin_console_repo::EmailSignatureRow>>, ApiError> {
    let rows =
        admin_console_repo::list_mailbox_signatures(&state.db, ctx.organization_id, mailbox_id)
            .await?;
    Ok(Json(rows))
}

#[derive(Debug, Deserialize)]
pub struct UpsertSignatureRequest {
    pub name: String,
    pub content_html: String,
    pub is_default: Option<bool>,
}

pub async fn create_mailbox_signature(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(mailbox_id): Path<Uuid>,
    Json(payload): Json<UpsertSignatureRequest>,
) -> Result<(StatusCode, Json<admin_console_repo::EmailSignatureRow>), ApiError> {
    let row = admin_console_repo::upsert_mailbox_signature(
        &state.db,
        ctx.organization_id,
        mailbox_id,
        &payload.name,
        &payload.content_html,
        payload.is_default.unwrap_or(true),
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn list_invitations(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<admin_console_repo::InvitationRow>>, ApiError> {
    let rows = admin_console_repo::list_org_invitations(&state.db, ctx.organization_id).await?;
    Ok(Json(rows))
}

pub async fn revoke_invitation(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(invitation_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    admin_console_repo::revoke_org_invitation(&state.db, ctx.organization_id, invitation_id)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_security_overview(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<admin_console_repo::SecurityOverview>, ApiError> {
    let ov = admin_console_repo::get_security_overview(&state.db, ctx.organization_id).await?;
    Ok(Json(ov))
}

pub async fn list_security_roles(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<serde_json::Value>, ApiError> {
    let (roles, assignments) = tokio::try_join!(
        admin_console_repo::ensure_and_list_org_roles(&state.db, ctx.organization_id),
        admin_console_repo::list_role_assignments(&state.db, ctx.organization_id),
    )?;
    Ok(Json(serde_json::json!({
        "roles": roles,
        "assignments": assignments,
    })))
}

#[derive(Debug, Deserialize)]
pub struct AssignOrgRoleRequest {
    pub role_id: Uuid,
    pub membership_id: Uuid,
}

pub async fn assign_security_role(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<AssignOrgRoleRequest>,
) -> Result<(StatusCode, Json<admin_console_repo::OrgRoleAssignmentRow>), ApiError> {
    let row = admin_console_repo::assign_org_role_checked(
        &state.db,
        ctx.organization_id,
        ctx.role,
        payload.role_id,
        payload.membership_id,
        ctx.user_id,
    )
    .await?;
    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.security_role_assigned",
        "org_role_assignment",
        Some(&row.id.to_string()),
        serde_json::json!({ "role_id": payload.role_id, "membership_id": payload.membership_id }),
        None,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn remove_security_role_assignment(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(assignment_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    admin_console_repo::remove_org_role_assignment(&state.db, ctx.organization_id, assignment_id)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_security_policies(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<admin_console_repo::OrgSecurityPolicyRow>, ApiError> {
    let policy =
        admin_console_repo::get_or_init_security_policy(&state.db, ctx.organization_id).await?;
    Ok(Json(policy))
}

#[derive(Debug, Deserialize)]
pub struct UpdateSecurityPoliciesRequest {
    pub spam_action: String,
    pub allowed_senders: Vec<String>,
    pub blocked_senders: Vec<String>,
    pub phishing_protection: bool,
    pub malware_scan: bool,
    pub attachment_scan: bool,
}

pub async fn update_security_policies(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<UpdateSecurityPoliciesRequest>,
) -> Result<Json<admin_console_repo::OrgSecurityPolicyRow>, ApiError> {
    let policy = admin_console_repo::update_security_policy(
        &state.db,
        ctx.organization_id,
        &payload.spam_action,
        payload.allowed_senders,
        payload.blocked_senders,
        payload.phishing_protection,
        payload.malware_scan,
        payload.attachment_scan,
    )
    .await?;
    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.security_policy_updated",
        "org_security_policy",
        None,
        serde_json::json!({ "spam_action": policy.spam_action }),
        None,
    )
    .await?;
    Ok(Json(policy))
}

pub async fn list_quarantine(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<admin_console_repo::QuarantinedMessageRow>>, ApiError> {
    let rows =
        admin_console_repo::list_quarantined_messages(&state.db, ctx.organization_id).await?;
    Ok(Json(rows))
}

pub async fn release_quarantine(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    admin_console_repo::update_quarantine_status(&state.db, ctx.organization_id, id, "released")
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn delete_quarantine(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    admin_console_repo::update_quarantine_status(&state.db, ctx.organization_id, id, "deleted")
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_dsr(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
) -> Result<Json<Vec<admin_console_repo::DataSubjectRequestRow>>, ApiError> {
    let rows = admin_console_repo::list_dsr_requests(&state.db, ctx.organization_id).await?;
    Ok(Json(rows))
}

#[derive(Debug, Deserialize)]
pub struct CreateDsrRequest {
    pub request_type: String,
    pub requester_email: String,
    pub notes: Option<String>,
}

pub async fn create_dsr(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<CreateDsrRequest>,
) -> Result<(StatusCode, Json<admin_console_repo::DataSubjectRequestRow>), ApiError> {
    let row = admin_console_repo::create_dsr_request(
        &state.db,
        ctx.organization_id,
        &payload.request_type,
        &payload.requester_email,
        payload.notes.as_deref().unwrap_or(""),
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

#[derive(Debug, Deserialize)]
pub struct PagedMembersQuery {
    pub page: Option<i64>,
    pub per_page: Option<i64>,
    pub search: Option<String>,
    pub filter: Option<String>,
    pub sort_by: Option<String>,
    pub sort_dir: Option<String>,
}

pub async fn list_members_paged(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    axum::extract::Query(q): axum::extract::Query<PagedMembersQuery>,
) -> Result<Json<org_repo::PagedMembersResult>, ApiError> {
    let res = org_repo::list_org_members_paged(
        &state.db,
        ctx.organization_id,
        q.page.unwrap_or(1),
        q.per_page.unwrap_or(25),
        q.search.as_deref(),
        q.filter.as_deref(),
        q.sort_by.as_deref(),
        q.sort_dir.as_deref(),
    )
    .await?;
    Ok(Json(res))
}

#[derive(Debug, Deserialize)]
pub struct BulkAssignRoleRequest {
    pub role_id: Uuid,
    pub membership_ids: Vec<Uuid>,
}

pub async fn bulk_assign_member_role(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<BulkAssignRoleRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let updated = admin_console_repo::bulk_assign_org_role(
        &state.db,
        ctx.organization_id,
        ctx.role,
        payload.role_id,
        &payload.membership_ids,
        ctx.user_id,
    )
    .await?;
    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.bulk_role_assigned",
        "org_role",
        Some(&payload.role_id.to_string()),
        serde_json::json!({ "count": updated, "membership_ids": payload.membership_ids }),
        None,
    )
    .await?;
    Ok(Json(serde_json::json!({ "updated": updated })))
}

#[derive(Debug, Deserialize)]
pub struct CustomRoleRequest {
    pub name: String,
    pub description: String,
    pub permissions: Vec<String>,
}

pub async fn create_custom_security_role(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<CustomRoleRequest>,
) -> Result<(StatusCode, Json<admin_console_repo::OrgRbacRoleRow>), ApiError> {
    if payload.name.trim().is_empty() {
        return Err(AppError::Validation("Role name is required.".into()).into());
    }
    let row = admin_console_repo::create_custom_org_role(
        &state.db,
        ctx.organization_id,
        &payload.name,
        &payload.description,
        &payload.permissions,
    )
    .await?;
    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "org.custom_role_created",
        "org_role",
        Some(&row.id.to_string()),
        serde_json::json!({ "name": row.name }),
        None,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn update_custom_security_role(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(role_id): Path<Uuid>,
    Json(payload): Json<CustomRoleRequest>,
) -> Result<Json<admin_console_repo::OrgRbacRoleRow>, ApiError> {
    if payload.name.trim().is_empty() {
        return Err(AppError::Validation("Role name is required.".into()).into());
    }
    let row = admin_console_repo::update_custom_org_role(
        &state.db,
        ctx.organization_id,
        role_id,
        &payload.name,
        &payload.description,
        &payload.permissions,
    )
    .await?;
    Ok(Json(row))
}

#[derive(Debug, Deserialize)]
pub struct CreateInvitationRequest {
    pub email: String,
    pub role_type: Option<String>,
}

pub async fn create_invitation(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Json(payload): Json<CreateInvitationRequest>,
) -> Result<(StatusCode, Json<admin_console_repo::InvitationRow>), ApiError> {
    let role_type = match payload.role_type.as_deref() {
        Some("org_admin") => "org_admin",
        _ => "employee",
    };
    let row = admin_console_repo::create_org_invitation(
        &state.db,
        ctx.organization_id,
        &payload.email,
        role_type,
        ctx.user_id,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn resend_invitation(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(invitation_id): Path<Uuid>,
) -> Result<Json<admin_console_repo::InvitationRow>, ApiError> {
    let row =
        admin_console_repo::resend_org_invitation(&state.db, ctx.organization_id, invitation_id)
            .await?;
    Ok(Json(row))
}

#[derive(Debug, Deserialize)]
pub struct UpdateGroupRequest {
    pub name: String,
    pub description: Option<String>,
    pub delivery_policy: Option<String>,
    pub status: Option<String>,
}

pub async fn update_group(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(group_id): Path<Uuid>,
    Json(payload): Json<UpdateGroupRequest>,
) -> Result<StatusCode, ApiError> {
    admin_console_repo::update_distribution_group(
        &state.db,
        ctx.organization_id,
        group_id,
        &payload.name,
        payload.description.as_deref().unwrap_or(""),
        payload
            .delivery_policy
            .as_deref()
            .unwrap_or("internal_only"),
        payload.status.as_deref().unwrap_or("active"),
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_group_members(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(group_id): Path<Uuid>,
) -> Result<Json<Vec<admin_console_repo::GroupMemberRow>>, ApiError> {
    let rows =
        admin_console_repo::list_group_members(&state.db, ctx.organization_id, group_id).await?;
    Ok(Json(rows))
}

#[derive(Debug, Deserialize)]
pub struct AddGroupMemberRequest {
    pub membership_id: Uuid,
}

pub async fn add_group_member(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path(group_id): Path<Uuid>,
    Json(payload): Json<AddGroupMemberRequest>,
) -> Result<StatusCode, ApiError> {
    admin_console_repo::add_group_member(
        &state.db,
        ctx.organization_id,
        group_id,
        payload.membership_id,
    )
    .await?;
    Ok(StatusCode::CREATED)
}

pub async fn remove_group_member(
    State(state): State<AppState>,
    OrgAdminExtractor(ctx): OrgAdminExtractor,
    Path((group_id, membership_id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, ApiError> {
    admin_console_repo::remove_group_member(
        &state.db,
        ctx.organization_id,
        group_id,
        membership_id,
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}
