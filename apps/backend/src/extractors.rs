use axum::{
    extract::FromRequestParts,
    http::{header::COOKIE, request::Parts},
};
use simca_domain::{AppError, AuthUser, OrgRole, PlatformContext, TenantContext};
use simca_infrastructure::{
    repositories::{auth_repo, super_admin_repo},
    security::hash_token,
};

use crate::{error::ApiError, state::AppState};

pub const SESSION_COOKIE_NAME: &str = "simca_session";
pub const REFRESH_COOKIE_NAME: &str = "simca_refresh";

pub fn extract_cookie(parts: &Parts, name: &str) -> Option<String> {
    let cookie_header = parts.headers.get(COOKIE)?.to_str().ok()?;
    for pair in cookie_header.split(';') {
        let trimmed = pair.trim();
        if let Some((k, v)) = trimmed.split_once('=') {
            if k == name && !v.is_empty() {
                return Some(v.to_string());
            }
        }
    }
    None
}

pub struct AuthenticatedSession {
    pub user: AuthUser,
    pub active_organization_id: Option<uuid::Uuid>,
}

impl FromRequestParts<AppState> for AuthenticatedSession {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let raw_token = extract_cookie(parts, SESSION_COOKIE_NAME).ok_or(AppError::Unauthorized)?;
        let token_hash = hash_token(&raw_token);
        let (user, active_organization_id) =
            auth_repo::resolve_session_user(&state.db, &token_hash)
                .await?
                .ok_or(AppError::Unauthorized)?;

        Ok(Self {
            user,
            active_organization_id,
        })
    }
}

/// Verified tenant context derived strictly from server-side session + active membership.
pub struct TenantExtractor(pub TenantContext);

impl FromRequestParts<AppState> for TenantExtractor {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let session = AuthenticatedSession::from_request_parts(parts, state).await?;
        let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
        let ctx = auth_repo::resolve_tenant_context(&state.db, &session.user, org_id).await?;
        Ok(Self(ctx))
    }
}

/// Requires Owner or OrgAdmin role within the active organization.
pub struct OrgAdminExtractor(pub TenantContext);

impl FromRequestParts<AppState> for OrgAdminExtractor {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let TenantExtractor(ctx) = TenantExtractor::from_request_parts(parts, state).await?;
        if !matches!(ctx.role, OrgRole::Owner | OrgRole::OrgAdmin) {
            return Err(AppError::Forbidden.into());
        }
        Ok(Self(ctx))
    }
}

/// Requires platform-level SuperAdmin privileges or an active custom PlatformRole assignment.
pub struct SuperAdminExtractor(pub PlatformContext);

impl FromRequestParts<AppState> for SuperAdminExtractor {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let session = AuthenticatedSession::from_request_parts(parts, state).await?;
        let ctx = super_admin_repo::resolve_platform_context(&state.db, &session.user).await?;
        Ok(Self(ctx))
    }
}
