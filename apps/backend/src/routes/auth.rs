use axum::{
    extract::State,
    http::{
        header::{COOKIE, SET_COOKIE},
        HeaderMap, HeaderValue, StatusCode,
    },
    response::IntoResponse,
    Json,
};
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use simca_domain::AppError;
use simca_infrastructure::{
    repositories::{auth_repo, org_repo},
    security::{generate_opaque_token, hash_password, hash_token, verify_password},
};
use uuid::Uuid;
use validator::Validate;

use crate::{
    error::ApiError,
    extractors::{AuthenticatedSession, REFRESH_COOKIE_NAME, SESSION_COOKIE_NAME},
    state::AppState,
};

#[derive(Debug, Deserialize, Validate)]
pub struct RegisterOrgRequest {
    #[validate(email)]
    pub email: String,
    #[validate(length(min = 10, max = 128))]
    pub password: String,
    #[validate(length(min = 2, max = 120))]
    pub full_name: String,
    #[validate(length(min = 2, max = 120))]
    pub organization_name: String,
    #[validate(length(min = 2, max = 64))]
    pub organization_slug: String,
    pub phone_number: Option<String>,
}

#[derive(Debug, Deserialize, Validate)]
pub struct LoginRequest {
    #[validate(email)]
    pub email: String,
    #[validate(length(min = 1, max = 128))]
    pub password: String,
}

#[derive(Debug, Deserialize)]
pub struct SwitchOrgRequest {
    pub organization_id: Uuid,
}

#[derive(Debug, Serialize)]
pub struct AuthorizedPanels {
    pub mail_workspace: bool,
    pub org_admin: bool,
}

#[derive(Debug, Serialize, sqlx::FromRow)]
pub struct UserMailboxSummary {
    pub id: Uuid,
    pub email_address: String,
    pub display_name: Option<String>,
    pub mailbox_type: String,
    pub status: String,
}

#[derive(Debug, Serialize)]
pub struct MeResponse {
    pub user: MeUser,
    pub active_organization_id: Option<Uuid>,
    pub organizations: Vec<auth_repo::UserOrgSummary>,
    pub authorized_panels: AuthorizedPanels,
    pub onboarding_completed: bool,
    pub default_route: String,
    pub requires_org_selection: bool,
    pub mailboxes: Vec<UserMailboxSummary>,
    pub csrf_token: String,
}

#[derive(Debug, Serialize)]
pub struct MeUser {
    pub id: Uuid,
    pub email: String,
    pub full_name: String,
    pub is_super_admin: bool,
}

fn build_named_cookie(name: &str, raw_token: &str, max_age_secs: i64, secure: bool) -> String {
    let secure_attr = if secure { "; Secure" } else { "" };
    format!(
        "{name}={raw_token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age_secs}{secure_attr}"
    )
}

fn append_auth_cookies(
    headers: &mut HeaderMap,
    session_token: &str,
    refresh_token: &str,
    session_secs: i64,
    refresh_secs: i64,
    secure: bool,
) -> Result<(), ApiError> {
    let session_cookie =
        build_named_cookie(SESSION_COOKIE_NAME, session_token, session_secs, secure);
    let refresh_cookie =
        build_named_cookie(REFRESH_COOKIE_NAME, refresh_token, refresh_secs, secure);
    headers.append(
        SET_COOKIE,
        HeaderValue::from_str(&session_cookie).map_err(|e| ApiError(AppError::internal(e)))?,
    );
    headers.append(
        SET_COOKIE,
        HeaderValue::from_str(&refresh_cookie).map_err(|e| ApiError(AppError::internal(e)))?,
    );
    Ok(())
}

async fn check_login_rate_limit(state: &AppState, email: &str) -> Result<(), ApiError> {
    let mut conn = state.redis.clone();
    let key = format!("simca:v1:ratelimit:login:{}", email.to_lowercase());
    let count: i64 = redis::cmd("INCR")
        .arg(&key)
        .query_async(&mut conn)
        .await
        .map_err(|e| ApiError(AppError::internal(e)))?;
    if count == 1 {
        let _: () = redis::cmd("EXPIRE")
            .arg(&key)
            .arg(300)
            .query_async(&mut conn)
            .await
            .map_err(|e| ApiError(AppError::internal(e)))?;
    }
    if count > 10 {
        return Err(ApiError(AppError::RateLimited));
    }
    Ok(())
}

pub async fn register_organization(
    State(state): State<AppState>,
    Json(payload): Json<RegisterOrgRequest>,
) -> Result<impl IntoResponse, ApiError> {
    payload
        .validate()
        .map_err(|e| ApiError(AppError::Validation(e.to_string())))?;

    let normalized_phone = match payload.phone_number.as_deref().map(str::trim) {
        Some("") | None => None,
        Some(raw) => {
            let cleaned: String = raw
                .chars()
                .filter(|c| c.is_ascii_digit() || *c == '+')
                .collect();
            let digits_only = cleaned.strip_prefix('+').unwrap_or(&cleaned);
            if !(7..=15).contains(&digits_only.len())
                || !digits_only.chars().all(|c| c.is_ascii_digit())
            {
                return Err(ApiError(AppError::Validation(
                    "Please enter a valid phone number (7 to 15 digits).".to_string(),
                )));
            }
            Some(cleaned)
        }
    };

    if auth_repo::find_user_by_email(&state.db, &payload.email)
        .await?
        .is_some()
    {
        return Err(ApiError(AppError::Conflict(
            "An account with this email address already exists.".to_string(),
        )));
    }

    let password_hash = hash_password(payload.password).await?;
    let user_id: (Uuid,) = sqlx::query_as(
        r#"
        INSERT INTO users (email, password_hash, full_name, phone_number, status)
        VALUES ($1, $2, $3, $4, 'active')
        RETURNING id
        "#,
    )
    .bind(payload.email.trim().to_lowercase())
    .bind(&password_hash)
    .bind(payload.full_name.trim())
    .bind(normalized_phone.as_deref())
    .fetch_one(&state.db)
    .await
    .map_err(|e| ApiError(AppError::internal(e)))?;

    let org = org_repo::create_organization_with_owner(
        &state.db,
        &payload.organization_name,
        &payload.organization_slug.to_lowercase(),
        user_id.0,
    )
    .await?;

    let raw_token = generate_opaque_token();
    let refresh_token = generate_opaque_token();
    let csrf_token = generate_opaque_token();
    let now = Utc::now();

    auth_repo::create_session(
        &state.db,
        user_id.0,
        Some(org.id),
        &hash_token(&raw_token),
        &hash_token(&refresh_token),
        &csrf_token,
        false,
        now + Duration::hours(state.config.session_ttl_hours),
        now + Duration::days(state.config.refresh_ttl_days),
        None,
        None,
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(org.id),
        Some(user_id.0),
        "organization.registered",
        "organization",
        Some(&org.id.to_string()),
        serde_json::json!({ "slug": org.slug }),
        None,
    )
    .await?;

    let mut headers = HeaderMap::new();
    append_auth_cookies(
        &mut headers,
        &raw_token,
        &refresh_token,
        state.config.session_ttl_hours * 3600,
        state.config.refresh_ttl_days * 86400,
        state.config.cookie_secure,
    )?;

    Ok((
        StatusCode::CREATED,
        headers,
        Json(serde_json::json!({
            "organization": org,
            "csrf_token": csrf_token
        })),
    ))
}

async fn build_me_response(
    pool: &sqlx::PgPool,
    user: MeUser,
    active_organization_id: Option<Uuid>,
    organizations: Vec<auth_repo::UserOrgSummary>,
    csrf_token: String,
) -> Result<MeResponse, ApiError> {
    let active_org = active_organization_id.and_then(|id| {
        organizations
            .iter()
            .find(|o| o.organization_id == id && o.membership_status == "active")
    });

    let mail_workspace = active_org.is_some();
    let org_admin = matches!(
        active_org.map(|o| o.role_type.as_str()),
        Some("owner" | "org_admin")
    );

    let mut onboarding_completed = false;
    let mut mailboxes = Vec::new();

    if let Some(org_id) = active_organization_id {
        let ob_fut = sqlx::query_as::<_, (String, Option<chrono::DateTime<chrono::Utc>>)>(
            "SELECT current_state, completed_at FROM organization_onboarding_progress WHERE organization_id = $1",
        )
        .bind(org_id)
        .fetch_optional(pool);

        let mbx_fut = sqlx::query_as::<_, UserMailboxSummary>(
            r#"
            SELECT m.id, m.email_address, m.display_name, m.mailbox_type, m.status
            FROM mailboxes m
            JOIN organization_memberships om ON om.id = m.membership_id
            WHERE m.organization_id = $1
              AND om.user_id = $2
              AND om.status = 'active'
              AND m.deleted_at IS NULL
            ORDER BY m.created_at ASC
            "#,
        )
        .bind(org_id)
        .bind(user.id)
        .fetch_all(pool);

        let (ob_row, mbx_rows) =
            tokio::try_join!(ob_fut, mbx_fut).map_err(|e| ApiError(AppError::internal(e)))?;

        if let Some((state, completed_at)) = ob_row {
            onboarding_completed = completed_at.is_some() || state == "COMPLETED";
        }
        mailboxes = mbx_rows;
    }

    let default_route = if org_admin && !onboarding_completed {
        "/organization-admin/setup".to_string()
    } else if org_admin {
        "/admin".to_string()
    } else {
        "/mail".to_string()
    };

    let requires_org_selection = organizations.len() > 1;

    Ok(MeResponse {
        user,
        active_organization_id,
        organizations,
        authorized_panels: AuthorizedPanels {
            mail_workspace,
            org_admin,
        },
        onboarding_completed,
        default_route,
        requires_org_selection,
        mailboxes,
        csrf_token,
    })
}

pub async fn login(
    State(state): State<AppState>,
    Json(payload): Json<LoginRequest>,
) -> Result<impl IntoResponse, ApiError> {
    payload
        .validate()
        .map_err(|e| ApiError(AppError::Validation(e.to_string())))?;

    check_login_rate_limit(&state, &payload.email).await?;

    let user = auth_repo::find_user_by_email(&state.db, &payload.email)
        .await?
        .ok_or(AppError::Unauthorized)?;

    if user.status == "pending_activation" {
        return Err(ApiError(AppError::Validation(
            "Your account is pending activation. Please use your activation link or contact your organization administrator.".to_string(),
        )));
    }
    if user.status != "active" {
        return Err(ApiError(AppError::Validation(
            "Your account is currently suspended. Please contact your organization administrator."
                .to_string(),
        )));
    }

    let valid = verify_password(payload.password, user.password_hash).await?;
    if !valid {
        return Err(ApiError(AppError::Unauthorized));
    }

    let orgs = auth_repo::list_user_organizations(&state.db, user.id).await?;
    let active_org_id = orgs.first().map(|o| o.organization_id);

    let raw_token = generate_opaque_token();
    let refresh_token = generate_opaque_token();
    let csrf_token = generate_opaque_token();
    let now = Utc::now();

    auth_repo::create_session(
        &state.db,
        user.id,
        active_org_id,
        &hash_token(&raw_token),
        &hash_token(&refresh_token),
        &csrf_token,
        false,
        now + Duration::hours(state.config.session_ttl_hours),
        now + Duration::days(state.config.refresh_ttl_days),
        None,
        None,
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        active_org_id,
        Some(user.id),
        "auth.login",
        "user",
        Some(&user.id.to_string()),
        serde_json::json!({}),
        None,
    )
    .await?;

    let mut headers = HeaderMap::new();
    append_auth_cookies(
        &mut headers,
        &raw_token,
        &refresh_token,
        state.config.session_ttl_hours * 3600,
        state.config.refresh_ttl_days * 86400,
        state.config.cookie_secure,
    )?;

    let me_res = build_me_response(
        &state.db,
        MeUser {
            id: user.id,
            email: user.email,
            full_name: user.full_name,
            is_super_admin: user.is_super_admin,
        },
        active_org_id,
        orgs,
        csrf_token,
    )
    .await?;

    Ok((StatusCode::OK, headers, Json(me_res)))
}

pub async fn me(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<Json<MeResponse>, ApiError> {
    let orgs = auth_repo::list_user_organizations(&state.db, session.user.user_id).await?;
    let me_res = build_me_response(
        &state.db,
        MeUser {
            id: session.user.user_id,
            email: session.user.email,
            full_name: session.user.full_name,
            is_super_admin: session.user.is_super_admin,
        },
        session.active_organization_id,
        orgs,
        session.user.csrf_token,
    )
    .await?;
    Ok(Json(me_res))
}

pub async fn switch_organization(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<SwitchOrgRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let ctx =
        auth_repo::switch_session_organization(&state.db, &session.user, payload.organization_id)
            .await?;

    auth_repo::record_audit_log(
        &state.db,
        Some(ctx.organization_id),
        Some(ctx.user_id),
        "auth.organization_switched",
        "organization",
        Some(&ctx.organization_id.to_string()),
        serde_json::json!({ "role": ctx.role.as_str() }),
        None,
    )
    .await?;

    Ok(Json(serde_json::json!({
        "active_organization_id": ctx.organization_id,
        "role": ctx.role.as_str(),
    })))
}

pub async fn logout(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<impl IntoResponse, ApiError> {
    auth_repo::revoke_session(&state.db, session.user.session_id, session.user.user_id).await?;

    let mut headers = HeaderMap::new();
    append_auth_cookies(&mut headers, "", "", 0, 0, state.config.cookie_secure)?;

    Ok((StatusCode::NO_CONTENT, headers))
}

pub async fn refresh_session(
    State(state): State<AppState>,
    req_headers: HeaderMap,
) -> Result<impl IntoResponse, ApiError> {
    let cookie_header = req_headers
        .get(COOKIE)
        .and_then(|v| v.to_str().ok())
        .ok_or(AppError::Unauthorized)?;

    let raw_refresh = cookie_header
        .split(';')
        .filter_map(|p| p.trim().split_once('='))
        .find(|(k, v)| *k == REFRESH_COOKIE_NAME && !v.is_empty())
        .map(|(_, v)| v.to_string())
        .ok_or(AppError::Unauthorized)?;

    let new_token = generate_opaque_token();
    let new_refresh = generate_opaque_token();
    let now = Utc::now();

    let rotated = auth_repo::rotate_session_tokens(
        &state.db,
        &hash_token(&raw_refresh),
        &hash_token(&new_token),
        &hash_token(&new_refresh),
        now + Duration::hours(state.config.session_ttl_hours),
        now + Duration::days(state.config.refresh_ttl_days),
    )
    .await?
    .ok_or(AppError::Unauthorized)?;

    let mut headers = HeaderMap::new();
    append_auth_cookies(
        &mut headers,
        &new_token,
        &new_refresh,
        state.config.session_ttl_hours * 3600,
        state.config.refresh_ttl_days * 86400,
        state.config.cookie_secure,
    )?;

    Ok((
        StatusCode::OK,
        headers,
        Json(
            serde_json::json!({ "refreshed": true, "user_id": rotated.0, "csrf_token": rotated.1 }),
        ),
    ))
}

#[derive(Debug, Deserialize, Validate)]
pub struct PasswordResetRequest {
    #[validate(email)]
    pub email: String,
}

pub async fn request_password_reset(
    State(state): State<AppState>,
    Json(payload): Json<PasswordResetRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    payload
        .validate()
        .map_err(|e| ApiError(AppError::Validation(e.to_string())))?;

    check_login_rate_limit(&state, &format!("pwreset:{}", payload.email)).await?;

    if let Some(user) = auth_repo::find_user_by_email(&state.db, &payload.email).await? {
        let raw_token = generate_opaque_token();
        auth_repo::create_password_reset_token(
            &state.db,
            user.id,
            &hash_token(&raw_token),
            Utc::now() + Duration::hours(1),
        )
        .await?;

        auth_repo::record_audit_log(
            &state.db,
            None,
            Some(user.id),
            "auth.password_reset_requested",
            "user",
            Some(&user.id.to_string()),
            serde_json::json!({}),
            None,
        )
        .await?;
    }

    // Always return generic success to prevent email enumeration
    Ok(Json(serde_json::json!({ "sent": true })))
}

#[derive(Debug, Deserialize)]
pub struct PasswordResetConfirmRequest {
    pub token: String,
    pub new_password: String,
}

pub async fn confirm_password_reset(
    State(state): State<AppState>,
    Json(payload): Json<PasswordResetConfirmRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    if payload.new_password.len() < 10 {
        return Err(ApiError(AppError::Validation(
            "Password must be at least 10 characters.".to_string(),
        )));
    }
    let password_hash = hash_password(payload.new_password).await?;
    let user_id =
        auth_repo::confirm_password_reset(&state.db, &hash_token(&payload.token), &password_hash)
            .await?;

    auth_repo::record_audit_log(
        &state.db,
        None,
        Some(user_id),
        "auth.password_reset_confirmed",
        "user",
        Some(&user_id.to_string()),
        serde_json::json!({}),
        None,
    )
    .await?;

    Ok(Json(serde_json::json!({ "reset": true })))
}

#[derive(Debug, Deserialize)]
pub struct ActivateEmployeeRequest {
    pub token: String,
    pub password: String,
}

pub async fn activate_employee(
    State(state): State<AppState>,
    Json(payload): Json<ActivateEmployeeRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    simca_infrastructure::repositories::provisioning_repo::activate_employee_with_token(
        &state.db,
        &payload.token,
        &payload.password,
    )
    .await?;

    Ok(Json(serde_json::json!({ "activated": true })))
}
