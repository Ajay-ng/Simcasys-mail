use crate::error::ApiError;
use crate::extractors::AuthenticatedSession;
use crate::state::AppState;
use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::Json;
use serde::{Deserialize, Serialize};
use simca_domain::AppError;
use simca_infrastructure::blob_storage::BlobStorage;
use simca_infrastructure::repositories::{auth_repo, profile_repo};
use simca_infrastructure::security::{hash_password, verify_password};
use uuid::Uuid;

pub async fn get_profile(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<Json<profile_repo::UserProfileOverview>, ApiError> {
    let overview = profile_repo::get_profile_overview(
        &state.db,
        session.user.user_id,
        session.active_organization_id,
    )
    .await?;
    Ok(Json(overview))
}

#[derive(Debug, Deserialize)]
pub struct UpdatePersonalProfileRequest {
    pub full_name: String,
    pub display_name: Option<String>,
    pub phone_number: Option<String>,
    pub location: Option<String>,
}

pub async fn update_profile(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<UpdatePersonalProfileRequest>,
) -> Result<Json<profile_repo::UserProfileOverview>, ApiError> {
    if payload.full_name.trim().len() < 2 {
        return Err(AppError::Validation("Full name must be at least 2 characters.".into()).into());
    }

    profile_repo::update_personal_profile(
        &state.db,
        session.user.user_id,
        session.active_organization_id,
        &payload.full_name,
        payload
            .display_name
            .as_deref()
            .unwrap_or(&payload.full_name),
        payload.phone_number.as_deref().unwrap_or(""),
        payload.location.as_deref().unwrap_or(""),
    )
    .await?;

    auth_repo::record_audit_log(
        &state.db,
        session.active_organization_id,
        Some(session.user.user_id),
        "user.profile_updated",
        "user",
        Some(&session.user.user_id.to_string()),
        serde_json::json!({ "full_name": payload.full_name.trim() }),
        None,
    )
    .await?;

    let overview = profile_repo::get_profile_overview(
        &state.db,
        session.user.user_id,
        session.active_organization_id,
    )
    .await?;
    Ok(Json(overview))
}

pub async fn upload_profile_photo(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    headers: HeaderMap,
    body: Bytes,
) -> Result<Json<profile_repo::UserProfileOverview>, ApiError> {
    const MAX_AVATAR_BYTES: usize = 2 * 1024 * 1024;
    if body.is_empty() {
        return Err(AppError::Validation("Image file cannot be empty.".into()).into());
    }
    if body.len() > MAX_AVATAR_BYTES {
        return Err(AppError::Validation("Profile photo must be 2 MB or smaller.".into()).into());
    }

    let content_type = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream");

    let ext = match content_type {
        "image/png" => "png",
        "image/jpeg" | "image/jpg" => "jpg",
        "image/webp" => "webp",
        _ => {
            return Err(AppError::Validation(
                "Only PNG, JPEG, and WEBP profile photos are supported.".into(),
            )
            .into())
        }
    };

    let filename = format!("{}_{}.{}", session.user.user_id, Uuid::new_v4(), ext);
    let blob_key = format!("avatars/{filename}");
    let storage = BlobStorage::from_env();
    storage.put_blob(&blob_key, content_type, &body).await?;

    let prev = profile_repo::set_avatar_metadata(
        &state.db,
        session.user.user_id,
        Some(&filename),
        Some(content_type),
        Some(body.len() as i64),
    )
    .await?;

    if let Some(old_key) = prev {
        let _ = storage.delete_blob(&format!("avatars/{old_key}")).await;
    }

    let overview = profile_repo::get_profile_overview(
        &state.db,
        session.user.user_id,
        session.active_organization_id,
    )
    .await?;
    Ok(Json(overview))
}

pub async fn get_profile_photo(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<(HeaderMap, Bytes), ApiError> {
    let meta = profile_repo::get_avatar_metadata(&state.db, session.user.user_id)
        .await?
        .ok_or(AppError::NotFound)?;
    let storage = BlobStorage::from_env();
    let bytes = storage.get_blob(&format!("avatars/{}", meta.0)).await?;
    let mut headers = HeaderMap::new();
    headers.insert(
        header::CONTENT_TYPE,
        meta.1
            .parse()
            .unwrap_or_else(|_| header::HeaderValue::from_static("image/png")),
    );
    headers.insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("private, max-age=300"),
    );
    Ok((headers, Bytes::from(bytes)))
}

pub async fn delete_profile_photo(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<StatusCode, ApiError> {
    let prev = profile_repo::set_avatar_metadata(&state.db, session.user.user_id, None, None, None)
        .await?;
    if let Some(old_key) = prev {
        let storage = BlobStorage::from_env();
        let _ = storage.delete_blob(&format!("avatars/{old_key}")).await;
    }
    Ok(StatusCode::NO_CONTENT)
}

pub async fn get_preferences(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<Json<profile_repo::UserPreferencesRow>, ApiError> {
    let prefs = profile_repo::get_or_init_preferences(&state.db, session.user.user_id).await?;
    Ok(Json(prefs))
}

pub async fn update_preferences(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<profile_repo::UpdatePreferencesInput>,
) -> Result<Json<profile_repo::UserPreferencesRow>, ApiError> {
    let prefs = profile_repo::update_preferences(&state.db, session.user.user_id, payload).await?;
    Ok(Json(prefs))
}

pub async fn get_email_settings(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<Json<profile_repo::UserEmailSettingsResponse>, ApiError> {
    let res = profile_repo::get_email_settings(
        &state.db,
        session.user.user_id,
        session.active_organization_id,
    )
    .await?;
    Ok(Json(res))
}

#[derive(Debug, Deserialize)]
pub struct UpdateEmailSettingsRequest {
    pub default_reply_mode: Option<String>,
    pub include_signature_new: Option<bool>,
    pub include_signature_reply: Option<bool>,
    pub reply_to_address: Option<String>,
}

pub async fn update_email_settings(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<UpdateEmailSettingsRequest>,
) -> Result<Json<profile_repo::UserEmailSettingsResponse>, ApiError> {
    profile_repo::update_preferences(
        &state.db,
        session.user.user_id,
        profile_repo::UpdatePreferencesInput {
            theme_mode: None,
            timezone: None,
            date_format: None,
            time_format: None,
            first_day_of_week: None,
            email_notifications: None,
            in_app_notifications: None,
            security_alerts: None,
            default_reply_mode: payload.default_reply_mode,
            include_signature_new: payload.include_signature_new,
            include_signature_reply: payload.include_signature_reply,
            reply_to_address: payload.reply_to_address,
        },
    )
    .await?;
    get_email_settings(State(state), session).await
}

#[derive(Debug, Deserialize)]
pub struct CreateOwnSignatureRequest {
    pub name: String,
    pub content_html: String,
    pub is_default: Option<bool>,
}

pub async fn create_own_signature(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<CreateOwnSignatureRequest>,
) -> Result<(StatusCode, Json<profile_repo::UserSignatureItem>), ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    if payload.name.trim().is_empty() {
        return Err(AppError::Validation("Signature name is required.".into()).into());
    }
    let sig = profile_repo::upsert_own_signature(
        &state.db,
        session.user.user_id,
        org_id,
        &payload.name,
        &payload.content_html,
        payload.is_default.unwrap_or(true),
    )
    .await?;
    Ok((StatusCode::CREATED, Json(sig)))
}

pub async fn delete_own_signature(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Path(signature_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    profile_repo::delete_own_signature(&state.db, session.user.user_id, org_id, signature_id)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, Deserialize)]
pub struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

pub async fn change_password(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<ChangePasswordRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    if payload.new_password.len() < 10 {
        return Err(
            AppError::Validation("New password must be at least 10 characters.".into()).into(),
        );
    }
    if payload.current_password == payload.new_password {
        return Err(AppError::Validation(
            "New password must be different from your current password.".into(),
        )
        .into());
    }

    let (current_hash,): (String,) =
        sqlx::query_as("SELECT password_hash FROM users WHERE id = $1 AND deleted_at IS NULL")
            .bind(session.user.user_id)
            .fetch_optional(&state.db)
            .await
            .map_err(AppError::internal)?
            .ok_or(AppError::NotFound)?;

    let valid = verify_password(payload.current_password, current_hash).await?;
    if !valid {
        return Err(AppError::Validation("Current password is incorrect.".into()).into());
    }

    let new_hash = hash_password(payload.new_password).await?;
    sqlx::query("UPDATE users SET password_hash = $2, updated_at = now() WHERE id = $1")
        .bind(session.user.user_id)
        .bind(new_hash)
        .execute(&state.db)
        .await
        .map_err(AppError::internal)?;

    auth_repo::record_audit_log(
        &state.db,
        session.active_organization_id,
        Some(session.user.user_id),
        "user.password_changed",
        "user",
        Some(&session.user.user_id.to_string()),
        serde_json::json!({}),
        None,
    )
    .await?;

    Ok(Json(serde_json::json!({ "updated": true })))
}

#[derive(Debug, Serialize)]
pub struct SecurityOverviewResponse {
    pub mfa_enabled: bool,
    pub recent_activity: Vec<profile_repo::SecurityActivityRow>,
}

pub async fn get_security(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<Json<SecurityOverviewResponse>, ApiError> {
    let (mfa_enabled,): (bool,) =
        sqlx::query_as("SELECT mfa_enabled FROM users WHERE id = $1 AND deleted_at IS NULL")
            .bind(session.user.user_id)
            .fetch_one(&state.db)
            .await
            .map_err(AppError::internal)?;
    let recent_activity =
        profile_repo::get_security_activity(&state.db, session.user.user_id).await?;
    Ok(Json(SecurityOverviewResponse {
        mfa_enabled,
        recent_activity,
    }))
}

#[derive(Debug, Deserialize)]
pub struct ToggleMfaRequest {
    pub enabled: bool,
}

pub async fn toggle_mfa(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<ToggleMfaRequest>,
) -> Result<Json<serde_json::Value>, ApiError> {
    sqlx::query("UPDATE users SET mfa_enabled = $2, updated_at = now() WHERE id = $1")
        .bind(session.user.user_id)
        .bind(payload.enabled)
        .execute(&state.db)
        .await
        .map_err(AppError::internal)?;

    auth_repo::record_audit_log(
        &state.db,
        session.active_organization_id,
        Some(session.user.user_id),
        if payload.enabled {
            "user.mfa_enabled"
        } else {
            "user.mfa_disabled"
        },
        "user",
        Some(&session.user.user_id.to_string()),
        serde_json::json!({}),
        None,
    )
    .await?;

    Ok(Json(serde_json::json!({ "mfa_enabled": payload.enabled })))
}

#[derive(Debug, Serialize)]
pub struct SessionItemDto {
    pub id: Uuid,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub mfa_verified: bool,
    pub created_at: chrono::DateTime<chrono::Utc>,
    pub expires_at: chrono::DateTime<chrono::Utc>,
    pub is_current: bool,
}

pub async fn list_sessions(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<Json<Vec<SessionItemDto>>, ApiError> {
    let rows = profile_repo::list_active_sessions(&state.db, session.user.user_id).await?;
    let items = rows
        .into_iter()
        .map(|r| SessionItemDto {
            is_current: r.id == session.user.session_id,
            id: r.id,
            ip_address: r.ip_address,
            user_agent: r.user_agent,
            mfa_verified: r.mfa_verified,
            created_at: r.created_at,
            expires_at: r.expires_at,
        })
        .collect();
    Ok(Json(items))
}

pub async fn revoke_session(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Path(session_id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    profile_repo::revoke_single_session(
        &state.db,
        session.user.user_id,
        session.user.session_id,
        session_id,
    )
    .await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn revoke_other_sessions(
    State(state): State<AppState>,
    session: AuthenticatedSession,
) -> Result<Json<serde_json::Value>, ApiError> {
    let revoked = profile_repo::revoke_other_sessions(
        &state.db,
        session.user.user_id,
        session.user.session_id,
    )
    .await?;
    Ok(Json(serde_json::json!({ "revoked": revoked })))
}
