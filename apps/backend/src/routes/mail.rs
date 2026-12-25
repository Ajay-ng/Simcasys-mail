use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use simca_domain::AppError;
use simca_infrastructure::repositories::mail_repo;
use uuid::Uuid;

use crate::{error::ApiError, extractors::AuthenticatedSession, state::AppState};

#[derive(Debug, Deserialize)]
pub struct MailboxQuery {
    pub mailbox_id: Uuid,
}

#[derive(Debug, Deserialize)]
pub struct ListMessagesQuery {
    pub mailbox_id: Uuid,
    pub folder: Option<String>,
    pub search: Option<String>,
    pub filter: Option<String>,
    pub page: Option<i64>,
    pub limit: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct ComposePayload {
    pub mailbox_id: Uuid,
    pub to: Vec<String>,
    pub cc: Option<Vec<String>>,
    pub bcc: Option<Vec<String>>,
    pub subject: String,
    pub body_html: Option<String>,
    pub body_text: Option<String>,
    pub attachment_ids: Option<Vec<Uuid>>,
    pub in_reply_to: Option<String>,
    pub idempotency_key: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateMessagePayload {
    pub mailbox_id: Uuid,
    pub is_read: Option<bool>,
    pub is_starred: Option<bool>,
    pub is_important: Option<bool>,
    pub is_pinned: Option<bool>,
    pub move_to_folder: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct BulkUpdateMessagesPayload {
    pub mailbox_id: Uuid,
    pub message_ids: Vec<Uuid>,
    pub is_read: Option<bool>,
    pub is_starred: Option<bool>,
    pub is_important: Option<bool>,
    pub is_pinned: Option<bool>,
    pub move_to_folder: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateFolderPayload {
    pub mailbox_id: Uuid,
    pub name: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateTagPayload {
    pub mailbox_id: Uuid,
    pub name: String,
    pub color: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UploadAttachmentPayload {
    pub mailbox_id: Uuid,
    pub filename: String,
    pub content_type: String,
    pub data_base64: String,
}

#[derive(Debug, Deserialize)]
pub struct InboundMailPayload {
    pub recipient_email: String,
    pub message_id_header: String,
    pub sender_address: String,
    pub sender_name: Option<String>,
    pub to: Option<Vec<String>>,
    pub cc: Option<Vec<String>>,
    pub subject: Option<String>,
    pub body_html: Option<String>,
    pub body_text: Option<String>,
}

fn decode_base64(input: &str) -> Result<Vec<u8>, AppError> {
    let clean: String = input.chars().filter(|c| !c.is_whitespace()).collect();
    if clean.len() % 4 != 0 {
        return Err(AppError::Validation(
            "Invalid base64 attachment payload.".to_string(),
        ));
    }
    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    let val = |b: u8| -> Result<u8, AppError> {
        match b {
            b'A'..=b'Z' => Ok(b - b'A'),
            b'a'..=b'z' => Ok(b - b'a' + 26),
            b'0'..=b'9' => Ok(b - b'0' + 52),
            b'+' => Ok(62),
            b'/' => Ok(63),
            _ => Err(AppError::Validation(
                "Invalid base64 character.".to_string(),
            )),
        }
    };
    for chunk in clean.as_bytes().chunks_exact(4) {
        let a = val(chunk[0])?;
        let b = val(chunk[1])?;
        out.push((a << 2) | (b >> 4));
        if chunk[2] != b'=' {
            let c = val(chunk[2])?;
            out.push((b << 4) | (c >> 2));
            if chunk[3] != b'=' {
                let d = val(chunk[3])?;
                out.push((c << 6) | d);
            }
        }
    }
    Ok(out)
}

async fn verify_user_mailbox_cached(
    state: &AppState,
    org_id: Uuid,
    user_id: Uuid,
    mailbox_id: Uuid,
) -> Result<(Uuid, String, String), ApiError> {
    let key = format!("simca:v1:mbx:authz:{org_id}:{user_id}:{mailbox_id}");
    let mut conn = state.redis.clone();
    if let Ok(Some(cached)) = redis::cmd("GET")
        .arg(&key)
        .query_async::<Option<String>>(&mut conn)
        .await
    {
        if let Ok(val) = serde_json::from_str::<(Uuid, String, String)>(&cached) {
            return Ok(val);
        }
    }

    let val = mail_repo::verify_user_mailbox(&state.db, org_id, user_id, mailbox_id).await?;
    if let Ok(serialized) = serde_json::to_string(&val) {
        let _: Result<(), _> = redis::cmd("SET")
            .arg(&key)
            .arg(serialized)
            .arg("EX")
            .arg(30)
            .query_async(&mut conn)
            .await;
    }
    Ok(val)
}

async fn invalidate_folders_cache(state: &AppState, org_id: Uuid, mailbox_id: Uuid) {
    let key = format!("simca:v1:mail:folders:{org_id}:{mailbox_id}");
    let mut conn = state.redis.clone();
    let _: Result<(), _> = redis::cmd("DEL").arg(&key).query_async(&mut conn).await;
}

pub async fn list_folders(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Query(q): Query<MailboxQuery>,
) -> Result<Json<Vec<mail_repo::MailFolderRow>>, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    verify_user_mailbox_cached(&state, org_id, session.user.user_id, q.mailbox_id).await?;

    let cache_key = format!("simca:v1:mail:folders:{org_id}:{}", q.mailbox_id);
    let mut conn = state.redis.clone();
    if let Ok(Some(cached)) = redis::cmd("GET")
        .arg(&cache_key)
        .query_async::<Option<String>>(&mut conn)
        .await
    {
        if let Ok(folders) = serde_json::from_str::<Vec<mail_repo::MailFolderRow>>(&cached) {
            return Ok(Json(folders));
        }
    }

    let folders = mail_repo::ensure_system_folders(&state.db, org_id, q.mailbox_id).await?;
    if let Ok(serialized) = serde_json::to_string(&folders) {
        let _: Result<(), _> = redis::cmd("SET")
            .arg(&cache_key)
            .arg(serialized)
            .arg("EX")
            .arg(30)
            .query_async(&mut conn)
            .await;
    }
    Ok(Json(folders))
}

pub async fn create_folder(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<CreateFolderPayload>,
) -> Result<(StatusCode, Json<mail_repo::MailFolderRow>), ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    mail_repo::verify_user_mailbox(&state.db, org_id, session.user.user_id, payload.mailbox_id)
        .await?;
    let row =
        mail_repo::create_custom_folder(&state.db, org_id, payload.mailbox_id, &payload.name)
            .await?;
    invalidate_folders_cache(&state, org_id, payload.mailbox_id).await;
    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn list_tags(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Query(q): Query<MailboxQuery>,
) -> Result<Json<Vec<mail_repo::MailTagRow>>, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    verify_user_mailbox_cached(&state, org_id, session.user.user_id, q.mailbox_id).await?;
    let tags = mail_repo::list_tags(&state.db, org_id, q.mailbox_id).await?;
    Ok(Json(tags))
}

pub async fn create_tag(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<CreateTagPayload>,
) -> Result<(StatusCode, Json<mail_repo::MailTagRow>), ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    verify_user_mailbox_cached(&state, org_id, session.user.user_id, payload.mailbox_id).await?;
    let row = mail_repo::create_tag(
        &state.db,
        org_id,
        payload.mailbox_id,
        &payload.name,
        payload.color.as_deref(),
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn list_messages(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Query(q): Query<ListMessagesQuery>,
) -> Result<Json<mail_repo::PaginatedMessages>, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    verify_user_mailbox_cached(&state, org_id, session.user.user_id, q.mailbox_id).await?;
    let folder = q.folder.as_deref().unwrap_or("inbox");
    let page = q.page.unwrap_or(1);
    let limit = q.limit.unwrap_or(25);
    let res = mail_repo::list_messages(
        &state.db,
        org_id,
        q.mailbox_id,
        folder,
        q.search.as_deref(),
        q.filter.as_deref(),
        page,
        limit,
    )
    .await?;
    Ok(Json(res))
}

pub async fn get_message(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Path(message_id): Path<Uuid>,
    Query(q): Query<MailboxQuery>,
) -> Result<Json<mail_repo::EmailMessageDetail>, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    verify_user_mailbox_cached(&state, org_id, session.user.user_id, q.mailbox_id).await?;
    let detail = mail_repo::get_message(&state.db, org_id, q.mailbox_id, message_id).await?;
    Ok(Json(detail))
}

pub async fn save_draft(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<ComposePayload>,
) -> Result<(StatusCode, Json<mail_repo::EmailMessageRow>), ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    let (_, sender_addr, sender_name) =
        mail_repo::verify_user_mailbox(&state.db, org_id, session.user.user_id, payload.mailbox_id)
            .await?;

    let row = mail_repo::save_draft(
        &state.db,
        org_id,
        payload.mailbox_id,
        &sender_addr,
        &sender_name,
        mail_repo::ComposeInput {
            to: payload.to,
            cc: payload.cc.unwrap_or_default(),
            bcc: payload.bcc.unwrap_or_default(),
            subject: payload.subject,
            body_html: payload.body_html.unwrap_or_default(),
            body_text: payload.body_text.unwrap_or_default(),
            attachment_ids: payload.attachment_ids.unwrap_or_default(),
            in_reply_to: payload.in_reply_to,
            idempotency_key: None,
        },
    )
    .await?;

    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn send_message(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<ComposePayload>,
) -> Result<(StatusCode, Json<mail_repo::EmailMessageRow>), ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    let (_, sender_addr, sender_name) =
        verify_user_mailbox_cached(&state, org_id, session.user.user_id, payload.mailbox_id)
            .await?;

    let row = mail_repo::queue_outbound_message(
        &state.db,
        org_id,
        payload.mailbox_id,
        &sender_addr,
        &sender_name,
        mail_repo::ComposeInput {
            to: payload.to,
            cc: payload.cc.unwrap_or_default(),
            bcc: payload.bcc.unwrap_or_default(),
            subject: payload.subject,
            body_html: payload.body_html.unwrap_or_default(),
            body_text: payload.body_text.unwrap_or_default(),
            attachment_ids: payload.attachment_ids.unwrap_or_default(),
            in_reply_to: payload.in_reply_to,
            idempotency_key: payload.idempotency_key,
        },
    )
    .await?;

    invalidate_folders_cache(&state, org_id, payload.mailbox_id).await;
    Ok((StatusCode::ACCEPTED, Json(row)))
}

pub async fn get_submission_status(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Path(idempotency_key): Path<Uuid>,
    Query(q): Query<MailboxQuery>,
) -> Result<Json<mail_repo::EmailMessageRow>, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    verify_user_mailbox_cached(&state, org_id, session.user.user_id, q.mailbox_id).await?;
    let row = mail_repo::get_submission_by_idempotency_key(
        &state.db,
        org_id,
        q.mailbox_id,
        idempotency_key,
    )
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(row))
}

pub async fn update_message(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Path(message_id): Path<Uuid>,
    Json(payload): Json<UpdateMessagePayload>,
) -> Result<Json<mail_repo::EmailMessageRow>, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    verify_user_mailbox_cached(&state, org_id, session.user.user_id, payload.mailbox_id).await?;
    let row = mail_repo::update_message_flags(
        &state.db,
        org_id,
        payload.mailbox_id,
        message_id,
        payload.is_read,
        payload.is_starred,
        payload.is_important,
        payload.is_pinned,
        payload.move_to_folder.as_deref(),
    )
    .await?;
    invalidate_folders_cache(&state, org_id, payload.mailbox_id).await;
    Ok(Json(row))
}

pub async fn bulk_update_messages(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<BulkUpdateMessagesPayload>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    verify_user_mailbox_cached(&state, org_id, session.user.user_id, payload.mailbox_id).await?;
    let updated = mail_repo::bulk_update_messages(
        &state.db,
        org_id,
        payload.mailbox_id,
        &payload.message_ids,
        payload.is_read,
        payload.is_starred,
        payload.is_important,
        payload.is_pinned,
        payload.move_to_folder.as_deref(),
    )
    .await?;
    invalidate_folders_cache(&state, org_id, payload.mailbox_id).await;
    Ok(Json(serde_json::json!({ "updated": updated })))
}

pub async fn upload_attachment(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Json(payload): Json<UploadAttachmentPayload>,
) -> Result<(StatusCode, Json<mail_repo::EmailAttachmentRow>), ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    mail_repo::verify_user_mailbox(&state.db, org_id, session.user.user_id, payload.mailbox_id)
        .await?;
    let bytes = decode_base64(&payload.data_base64)?;
    let row = mail_repo::save_attachment(
        &state.db,
        org_id,
        payload.mailbox_id,
        &payload.filename,
        &payload.content_type,
        &bytes,
    )
    .await?;
    Ok((StatusCode::CREATED, Json(row)))
}

pub async fn download_attachment(
    State(state): State<AppState>,
    session: AuthenticatedSession,
    Path(attachment_id): Path<Uuid>,
    Query(q): Query<MailboxQuery>,
) -> Result<impl IntoResponse, ApiError> {
    let org_id = session.active_organization_id.ok_or(AppError::Forbidden)?;
    mail_repo::verify_user_mailbox(&state.db, org_id, session.user.user_id, q.mailbox_id).await?;
    let (att, bytes) =
        mail_repo::get_attachment(&state.db, org_id, q.mailbox_id, attachment_id).await?;

    let mut headers = HeaderMap::new();
    if let Ok(val) = header::HeaderValue::from_str(&att.content_type) {
        headers.insert(header::CONTENT_TYPE, val);
    }
    if let Ok(disp) =
        header::HeaderValue::from_str(&format!("attachment; filename=\"{}\"", att.filename))
    {
        headers.insert(header::CONTENT_DISPOSITION, disp);
    }

    Ok((StatusCode::OK, headers, bytes))
}

pub async fn ingest_inbound_mail(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(payload): Json<InboundMailPayload>,
) -> Result<Json<serde_json::Value>, ApiError> {
    let expected_secret = std::env::var("INTERNAL_MAIL_SECRET").unwrap_or_default();
    let supplied = headers
        .get("x-simca-mail-secret")
        .and_then(|v| v.to_str().ok())
        .unwrap_or_default();
    if expected_secret.is_empty() || supplied != expected_secret {
        return Err(ApiError(AppError::Unauthorized));
    }

    let inserted = mail_repo::ingest_inbound_message(
        &state.db,
        mail_repo::InboundMessageInput {
            recipient_email: payload.recipient_email,
            message_id_header: payload.message_id_header,
            sender_address: payload.sender_address,
            sender_name: payload.sender_name.unwrap_or_default(),
            to: payload.to.unwrap_or_default(),
            cc: payload.cc.unwrap_or_default(),
            subject: payload.subject.unwrap_or_default(),
            body_html: payload.body_html.unwrap_or_default(),
            body_text: payload.body_text.unwrap_or_default(),
        },
    )
    .await?;

    Ok(Json(serde_json::json!({
        "delivered": inserted.is_some(),
        "duplicate": inserted.is_none(),
    })))
}
