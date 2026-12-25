use chrono::{DateTime, Duration as ChronoDuration, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use simca_domain::AppError;
use sqlx::{FromRow, PgPool};
use std::path::PathBuf;
use uuid::Uuid;

use crate::smtp::{
    submit_rfc5322_via_smtp, OutgoingAttachment, OutgoingMimeMessage, SmtpConfig,
    SmtpDeliveryOutcome,
};

pub type MailResult<T> = Result<T, AppError>;

const MAX_ATTACHMENT_BYTES: usize = 25 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES: [&str; 6] = [
    "text/",
    "image/",
    "application/pdf",
    "application/json",
    "application/zip",
    "application/vnd.",
];

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct MailFolderRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub mailbox_id: Uuid,
    pub name: String,
    pub slug: String,
    pub folder_type: String,
    pub unread_count: i64,
}

#[derive(Debug, Serialize, FromRow)]
pub struct EmailAttachmentRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub mailbox_id: Uuid,
    pub message_id: Option<Uuid>,
    pub filename: String,
    pub content_type: String,
    pub size_bytes: i64,
    pub storage_key: String,
    pub sha256_hex: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct EmailMessageRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub mailbox_id: Uuid,
    pub folder_id: Uuid,
    pub message_id_header: String,
    pub in_reply_to: Option<String>,
    pub thread_id: Uuid,
    pub direction: String,
    pub sender_address: String,
    pub sender_name: String,
    pub to_recipients: serde_json::Value,
    pub cc_recipients: serde_json::Value,
    pub bcc_recipients: serde_json::Value,
    pub subject: String,
    pub body_html: String,
    pub body_text: String,
    pub is_read: bool,
    pub is_starred: bool,
    pub is_important: bool,
    pub is_pinned: bool,
    pub delivery_status: String,
    pub smtp_code: Option<i32>,
    pub smtp_response: String,
    pub retry_count: i32,
    pub next_retry_at: Option<DateTime<Utc>>,
    pub sent_at: Option<DateTime<Utc>>,
    pub received_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct EmailMessageDetail {
    pub message: EmailMessageRow,
    pub attachments: Vec<EmailAttachmentRow>,
}

#[derive(Debug, Serialize)]
pub struct PaginatedMessages {
    pub items: Vec<EmailMessageRow>,
    pub total: i64,
    pub page: i64,
    pub limit: i64,
}

#[derive(Debug, Serialize, FromRow)]
pub struct EmailDeliveryLogRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub mailbox_id: Uuid,
    pub message_id: Option<Uuid>,
    pub direction: String,
    pub status: String,
    pub smtp_code: Option<i32>,
    pub detail: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OrgMailHealthSummary {
    pub queued_count: i64,
    pub sending_count: i64,
    pub sent_count: i64,
    pub delivered_count: i64,
    pub failed_count: i64,
    pub bounced_count: i64,
    pub inbound_count: i64,
}

pub fn attachment_storage_dir() -> PathBuf {
    std::env::var("SIMCA_ATTACHMENT_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("/tmp/simca-attachments"))
}

pub async fn verify_user_mailbox(
    pool: &PgPool,
    organization_id: Uuid,
    user_id: Uuid,
    mailbox_id: Uuid,
) -> MailResult<(Uuid, String, String)> {
    let row: Option<(Uuid, String, String)> = sqlx::query_as(
        r#"
        SELECT m.id, m.email_address, m.display_name
        FROM mailboxes m
        JOIN organization_memberships om ON om.id = m.membership_id
        WHERE m.id = $1
          AND m.organization_id = $2
          AND om.user_id = $3
          AND om.status = 'active'
          AND m.status = 'active'
          AND m.deleted_at IS NULL
        "#,
    )
    .bind(mailbox_id)
    .bind(organization_id)
    .bind(user_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    row.ok_or(AppError::Forbidden)
}

pub async fn ensure_system_folders(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
) -> MailResult<Vec<MailFolderRow>> {
    const SYSTEM_NAMES: [&str; 7] = [
        "Inbox", "Sent", "Drafts", "Outbox", "Spam", "Trash", "Archive",
    ];
    const SYSTEM_SLUGS: [&str; 7] = [
        "inbox", "sent", "drafts", "outbox", "spam", "trash", "archive",
    ];

    let fetch_folders = || {
        sqlx::query_as::<_, MailFolderRow>(
            r#"
            SELECT f.id, f.organization_id, f.mailbox_id, f.name, f.slug, f.folder_type,
                   COUNT(em.id) FILTER (WHERE em.is_read = FALSE AND em.deleted_at IS NULL) AS unread_count
            FROM mail_folders f
            LEFT JOIN email_messages em
              ON em.folder_id = f.id AND em.mailbox_id = f.mailbox_id AND em.organization_id = f.organization_id
            WHERE f.organization_id = $1 AND f.mailbox_id = $2
            GROUP BY f.id
            ORDER BY f.folder_type ASC, f.created_at ASC
            "#,
        )
        .bind(organization_id)
        .bind(mailbox_id)
        .fetch_all(pool)
    };

    let existing = fetch_folders().await.map_err(AppError::internal)?;
    let system_count = existing.iter().filter(|f| f.folder_type == "system").count();
    if system_count >= SYSTEM_SLUGS.len() {
        return Ok(existing);
    }

    let names: Vec<String> = SYSTEM_NAMES.iter().map(|s| (*s).to_string()).collect();
    let slugs: Vec<String> = SYSTEM_SLUGS.iter().map(|s| (*s).to_string()).collect();
    sqlx::query(
        r#"
        INSERT INTO mail_folders (organization_id, mailbox_id, name, slug, folder_type)
        SELECT $1, $2, n, s, 'system'
        FROM UNNEST($3::text[], $4::text[]) AS t(n, s)
        ON CONFLICT (mailbox_id, slug) DO NOTHING
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(&names)
    .bind(&slugs)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    fetch_folders().await.map_err(AppError::internal)
}

async fn folder_id_by_slug(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    slug: &str,
) -> MailResult<Uuid> {
    if let Some(id) = sqlx::query_scalar::<_, Uuid>(
        r#"
        SELECT id
        FROM mail_folders
        WHERE organization_id = $1 AND mailbox_id = $2 AND LOWER(slug) = LOWER($3)
        LIMIT 1
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(slug)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    {
        return Ok(id);
    }

    let folders = ensure_system_folders(pool, organization_id, mailbox_id).await?;
    folders
        .into_iter()
        .find(|f| f.slug.eq_ignore_ascii_case(slug))
        .map(|f| f.id)
        .ok_or_else(|| AppError::Validation(format!("Unknown mail folder: {slug}")))
}

#[derive(Debug, FromRow)]
struct EmailMessageListRowWithTotal {
    id: Uuid,
    organization_id: Uuid,
    mailbox_id: Uuid,
    folder_id: Uuid,
    message_id_header: String,
    in_reply_to: Option<String>,
    thread_id: Uuid,
    direction: String,
    sender_address: String,
    sender_name: String,
    to_recipients: serde_json::Value,
    cc_recipients: serde_json::Value,
    bcc_recipients: serde_json::Value,
    subject: String,
    body_html: String,
    body_text: String,
    is_read: bool,
    is_starred: bool,
    is_important: bool,
    is_pinned: bool,
    delivery_status: String,
    smtp_code: Option<i32>,
    smtp_response: String,
    retry_count: i32,
    next_retry_at: Option<DateTime<Utc>>,
    sent_at: Option<DateTime<Utc>>,
    received_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
    total_count: i64,
}

pub async fn list_messages(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    folder_slug: &str,
    search: Option<&str>,
    filter: Option<&str>,
    page: i64,
    limit: i64,
) -> MailResult<PaginatedMessages> {
    let folder_id = folder_id_by_slug(pool, organization_id, mailbox_id, folder_slug).await?;
    let safe_page = page.max(1);
    let safe_limit = limit.clamp(1, 100);
    let offset = (safe_page - 1) * safe_limit;
    let search_pattern = search
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("%{s}%"));
    let clean_filter = filter
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_ascii_lowercase());

    let rows = sqlx::query_as::<_, EmailMessageListRowWithTotal>(
        r#"
        SELECT id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
               direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
               subject, ''::text AS body_html, LEFT(body_text, 160) AS body_text,
               is_read, is_starred, is_important, is_pinned,
               delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
               sent_at, received_at, created_at, updated_at,
               COUNT(*) OVER() AS total_count
        FROM email_messages
        WHERE organization_id = $1
          AND mailbox_id = $2
          AND folder_id = $3
          AND deleted_at IS NULL
          AND ($4::text IS NULL OR subject ILIKE $4 OR sender_address ILIKE $4 OR body_text ILIKE $4)
          AND (
              $5::text IS NULL
              OR ($5 = 'unread' AND is_read = FALSE)
              OR ($5 = 'starred' AND is_starred = TRUE)
              OR ($5 = 'important' AND is_important = TRUE)
              OR ($5 = 'flagged' AND (is_starred = TRUE OR is_important = TRUE OR is_pinned = TRUE))
          )
        ORDER BY is_pinned DESC, created_at DESC
        LIMIT $6 OFFSET $7
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(folder_id)
    .bind(&search_pattern)
    .bind(&clean_filter)
    .bind(safe_limit)
    .bind(offset)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)?;

    let total = rows.first().map(|r| r.total_count).unwrap_or(0);
    let items = rows
        .into_iter()
        .map(|r| EmailMessageRow {
            id: r.id,
            organization_id: r.organization_id,
            mailbox_id: r.mailbox_id,
            folder_id: r.folder_id,
            message_id_header: r.message_id_header,
            in_reply_to: r.in_reply_to,
            thread_id: r.thread_id,
            direction: r.direction,
            sender_address: r.sender_address,
            sender_name: r.sender_name,
            to_recipients: r.to_recipients,
            cc_recipients: r.cc_recipients,
            bcc_recipients: r.bcc_recipients,
            subject: r.subject,
            body_html: r.body_html,
            body_text: r.body_text,
            is_read: r.is_read,
            is_starred: r.is_starred,
            is_important: r.is_important,
            is_pinned: r.is_pinned,
            delivery_status: r.delivery_status,
            smtp_code: r.smtp_code,
            smtp_response: r.smtp_response,
            retry_count: r.retry_count,
            next_retry_at: r.next_retry_at,
            sent_at: r.sent_at,
            received_at: r.received_at,
            created_at: r.created_at,
            updated_at: r.updated_at,
        })
        .collect();

    Ok(PaginatedMessages {
        items,
        total,
        page: safe_page,
        limit: safe_limit,
    })
}

pub async fn get_message(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    message_id: Uuid,
) -> MailResult<EmailMessageDetail> {
    let message = sqlx::query_as::<_, EmailMessageRow>(
        r#"
        SELECT id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
               direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
               subject, body_html, body_text, is_read, is_starred, is_important, is_pinned,
               delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
               sent_at, received_at, created_at, updated_at
        FROM email_messages
        WHERE id = $1 AND organization_id = $2 AND mailbox_id = $3 AND deleted_at IS NULL
        "#,
    )
    .bind(message_id)
    .bind(organization_id)
    .bind(mailbox_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)?;

    let attachments = sqlx::query_as::<_, EmailAttachmentRow>(
        r#"
        SELECT id, organization_id, mailbox_id, message_id, filename, content_type, size_bytes,
               storage_key, sha256_hex, created_at
        FROM email_attachments
        WHERE organization_id = $1 AND mailbox_id = $2 AND message_id = $3
        ORDER BY created_at ASC
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(message_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(EmailMessageDetail {
        message,
        attachments,
    })
}

pub struct ComposeInput {
    pub to: Vec<String>,
    pub cc: Vec<String>,
    pub bcc: Vec<String>,
    pub subject: String,
    pub body_html: String,
    pub body_text: String,
    pub attachment_ids: Vec<Uuid>,
    pub in_reply_to: Option<String>,
    pub idempotency_key: Option<Uuid>,
}

fn validate_recipient_list(list: &[String]) -> MailResult<Vec<String>> {
    let mut cleaned = Vec::new();
    for raw in list {
        let addr = raw.trim().to_lowercase();
        if addr.is_empty() {
            continue;
        }
        if !addr.contains('@') || addr.contains(' ') || addr.len() > 320 {
            return Err(AppError::Validation(format!(
                "Invalid recipient email address: {addr}"
            )));
        }
        cleaned.push(addr);
    }
    Ok(cleaned)
}

pub async fn save_draft(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    sender_address: &str,
    sender_name: &str,
    input: ComposeInput,
) -> MailResult<EmailMessageRow> {
    let drafts_folder_id = folder_id_by_slug(pool, organization_id, mailbox_id, "drafts").await?;
    let to = validate_recipient_list(&input.to)?;
    let cc = validate_recipient_list(&input.cc)?;
    let bcc = validate_recipient_list(&input.bcc)?;
    let msg_id_header = format!("<{}@simcamail.local>", Uuid::new_v4());

    let row = sqlx::query_as::<_, EmailMessageRow>(
        r#"
        INSERT INTO email_messages (
            organization_id, mailbox_id, folder_id, message_id_header, in_reply_to,
            direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
            subject, body_html, body_text, is_read, delivery_status
        )
        VALUES ($1, $2, $3, $4, $5, 'outbound', $6, $7, $8, $9, $10, $11, $12, $13, TRUE, 'draft')
        RETURNING id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
                  direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
                  subject, body_html, body_text, is_read, is_starred, is_important, is_pinned,
                  delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
                  sent_at, received_at, created_at, updated_at
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(drafts_folder_id)
    .bind(&msg_id_header)
    .bind(&input.in_reply_to)
    .bind(sender_address)
    .bind(sender_name)
    .bind(serde_json::json!(to))
    .bind(serde_json::json!(cc))
    .bind(serde_json::json!(bcc))
    .bind(input.subject.trim())
    .bind(&input.body_html)
    .bind(&input.body_text)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    if !input.attachment_ids.is_empty() {
        sqlx::query(
            r#"
            UPDATE email_attachments
            SET message_id = $1
            WHERE organization_id = $2 AND mailbox_id = $3 AND id = ANY($4)
            "#,
        )
        .bind(row.id)
        .bind(organization_id)
        .bind(mailbox_id)
        .bind(&input.attachment_ids)
        .execute(pool)
        .await
        .map_err(AppError::internal)?;
    }

    Ok(row)
}

/// Atomically validates, persists, and queues an outbound email inside a PostgreSQL transaction.
/// Guarantees idempotency via `idempotency_key` and notifies `simca-worker` via `pg_notify`.
pub async fn queue_outbound_message(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    sender_address: &str,
    sender_name: &str,
    input: ComposeInput,
) -> MailResult<EmailMessageRow> {
    let to = validate_recipient_list(&input.to)?;
    let cc = validate_recipient_list(&input.cc)?;
    let bcc = validate_recipient_list(&input.bcc)?;
    if to.is_empty() && cc.is_empty() && bcc.is_empty() {
        return Err(AppError::Validation(
            "Please enter at least one recipient.".to_string(),
        ));
    }

    let domain_part = sender_address.split('@').nth(1).unwrap_or("");
    let domain_ready: bool = sqlx::query_scalar(
        r#"
        SELECT EXISTS (
            SELECT 1 FROM domains
            WHERE organization_id = $1
              AND LOWER(domain_name) = LOWER($2)
              AND ownership_verified_at IS NOT NULL
              AND deleted_at IS NULL
        )
        "#,
    )
    .bind(organization_id)
    .bind(domain_part)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    if !domain_ready {
        return Err(AppError::Validation(
            "Sender domain must be verified before sending email.".to_string(),
        ));
    }

    let sent_id = folder_id_by_slug(pool, organization_id, mailbox_id, "sent").await?;
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    if let Some(idem_key) = input.idempotency_key {
        let existing = sqlx::query_as::<_, EmailMessageRow>(
            r#"
            SELECT id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
                   direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
                   subject, body_html, body_text, is_read, is_starred, is_important, is_pinned,
                   delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
                   sent_at, received_at, created_at, updated_at
            FROM email_messages
            WHERE organization_id = $1
              AND mailbox_id = $2
              AND idempotency_key = $3
              AND deleted_at IS NULL
            LIMIT 1
            "#,
        )
        .bind(organization_id)
        .bind(mailbox_id)
        .bind(idem_key)
        .fetch_optional(&mut *tx)
        .await
        .map_err(AppError::internal)?;

        if let Some(row) = existing {
            tx.commit().await.map_err(AppError::internal)?;
            return Ok(row);
        }
    }

    if !input.attachment_ids.is_empty() {
        let valid_count: i64 = sqlx::query_scalar(
            r#"
            SELECT COUNT(*)
            FROM email_attachments
            WHERE organization_id = $1 AND mailbox_id = $2 AND id = ANY($3)
            "#,
        )
        .bind(organization_id)
        .bind(mailbox_id)
        .bind(&input.attachment_ids)
        .fetch_one(&mut *tx)
        .await
        .map_err(AppError::internal)?;

        if valid_count != input.attachment_ids.len() as i64 {
            return Err(AppError::Validation(
                "One or more attachments are missing or still uploading.".to_string(),
            ));
        }
    }

    let msg_id_header = format!("<{}@{domain_part}>", Uuid::new_v4());

    let queued = sqlx::query_as::<_, EmailMessageRow>(
        r#"
        INSERT INTO email_messages (
            organization_id, mailbox_id, folder_id, message_id_header, in_reply_to,
            direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
            subject, body_html, body_text, is_read, delivery_status, idempotency_key
        )
        VALUES ($1, $2, $3, $4, $5, 'outbound', $6, $7, $8, $9, $10, $11, $12, $13, TRUE, 'queued', $14)
        RETURNING id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
                  direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
                  subject, body_html, body_text, is_read, is_starred, is_important, is_pinned,
                  delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
                  sent_at, received_at, created_at, updated_at
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(sent_id)
    .bind(&msg_id_header)
    .bind(&input.in_reply_to)
    .bind(sender_address)
    .bind(sender_name)
    .bind(serde_json::json!(to))
    .bind(serde_json::json!(cc))
    .bind(serde_json::json!(bcc))
    .bind(input.subject.trim())
    .bind(&input.body_html)
    .bind(&input.body_text)
    .bind(input.idempotency_key)
    .fetch_one(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    if !input.attachment_ids.is_empty() {
        sqlx::query(
            r#"
            UPDATE email_attachments
            SET message_id = $1
            WHERE organization_id = $2 AND mailbox_id = $3 AND id = ANY($4)
            "#,
        )
        .bind(queued.id)
        .bind(organization_id)
        .bind(mailbox_id)
        .bind(&input.attachment_ids)
        .execute(&mut *tx)
        .await
        .map_err(AppError::internal)?;
    }

    sqlx::query(
        "INSERT INTO email_delivery_logs (organization_id, mailbox_id, message_id, direction, status, detail) VALUES ($1, $2, $3, 'outbound', 'queued', 'Message queued for background SMTP delivery')",
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(queued.id)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    let _ = sqlx::query("SELECT pg_notify('simca_mail_outbox', $1)")
        .bind(queued.id.to_string())
        .execute(&mut *tx)
        .await;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(queued)
}

pub async fn get_submission_by_idempotency_key(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    idempotency_key: Uuid,
) -> MailResult<Option<EmailMessageRow>> {
    sqlx::query_as::<_, EmailMessageRow>(
        r#"
        SELECT id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
               direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
               subject, body_html, body_text, is_read, is_starred, is_important, is_pinned,
               delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
               sent_at, received_at, created_at, updated_at
        FROM email_messages
        WHERE organization_id = $1
          AND mailbox_id = $2
          AND idempotency_key = $3
          AND deleted_at IS NULL
        LIMIT 1
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(idempotency_key)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn queue_and_send_message(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    sender_address: &str,
    sender_name: &str,
    input: ComposeInput,
    smtp_cfg: Option<&SmtpConfig>,
) -> MailResult<EmailMessageRow> {
    let sent_id = folder_id_by_slug(pool, organization_id, mailbox_id, "sent").await?;
    let queued = queue_outbound_message(
        pool,
        organization_id,
        mailbox_id,
        sender_address,
        sender_name,
        input,
    )
    .await?;
    deliver_queued_message(pool, queued, sent_id, smtp_cfg).await
}

pub async fn deliver_queued_message(
    pool: &PgPool,
    msg: EmailMessageRow,
    sent_folder_id: Uuid,
    smtp_cfg: Option<&SmtpConfig>,
) -> MailResult<EmailMessageRow> {
    sqlx::query(
        "UPDATE email_messages SET delivery_status = 'sending', updated_at = now() WHERE id = $1",
    )
    .bind(msg.id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    let att_rows = sqlx::query_as::<_, EmailAttachmentRow>(
        r#"
        SELECT id, organization_id, mailbox_id, message_id, filename, content_type, size_bytes,
               storage_key, sha256_hex, created_at
        FROM email_attachments
        WHERE organization_id = $1 AND mailbox_id = $2 AND message_id = $3
        "#,
    )
    .bind(msg.organization_id)
    .bind(msg.mailbox_id)
    .bind(msg.id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)?;

    let mut loaded_blobs: Vec<(String, String, Vec<u8>)> = Vec::new();
    let mut attachment_error: Option<String> = None;
    let storage = crate::blob_storage::BlobStorage::from_env();
    for att in &att_rows {
        let blob_key = format!("attachments/{}", att.storage_key);
        let bytes = match storage.get_blob(&blob_key).await {
            Ok(b) => b,
            Err(blob_err) => {
                if crate::blob_storage::AzureBlobConfig::from_env().is_none() {
                    let legacy_path = attachment_storage_dir().join(&att.storage_key);
                    match tokio::fs::read(&legacy_path).await {
                        Ok(b) => b,
                        Err(fs_err) => {
                            tracing::error!(
                                message_id = %msg.id,
                                attachment_id = %att.id,
                                "attachment missing from local storage: {fs_err} (blob: {blob_err:?})"
                            );
                            attachment_error = Some(format!(
                                "Attachment '{}' is missing or unreadable in storage.",
                                att.filename
                            ));
                            break;
                        }
                    }
                } else {
                    tracing::error!(
                        message_id = %msg.id,
                        attachment_id = %att.id,
                        "attachment missing from Azure Blob Storage: {blob_err:?}"
                    );
                    attachment_error = Some(format!(
                        "Attachment '{}' could not be retrieved from Azure Blob Storage.",
                        att.filename
                    ));
                    break;
                }
            }
        };
        loaded_blobs.push((att.filename.clone(), att.content_type.clone(), bytes));
    }
    let out_atts: Vec<OutgoingAttachment<'_>> = loaded_blobs
        .iter()
        .map(|(f, c, b)| OutgoingAttachment {
            filename: f,
            content_type: c,
            bytes: b,
        })
        .collect();

    let to: Vec<String> = serde_json::from_value(msg.to_recipients.clone()).unwrap_or_default();
    let cc: Vec<String> = serde_json::from_value(msg.cc_recipients.clone()).unwrap_or_default();
    let bcc: Vec<String> = serde_json::from_value(msg.bcc_recipients.clone()).unwrap_or_default();

    let (internal_targets, has_external) =
        resolve_internal_recipients(pool, &to, &cc, &bcc).await?;

    let outcome = if let Some(err_msg) = attachment_error {
        SmtpDeliveryOutcome::Failed {
            code: None,
            response: err_msg,
        }
    } else {
        match smtp_cfg {
            Some(cfg) => {
                let smtp_res = submit_rfc5322_via_smtp(
                    cfg,
                    &OutgoingMimeMessage {
                        message_id_header: &msg.message_id_header,
                        from_address: &msg.sender_address,
                        from_name: &msg.sender_name,
                        to: &to,
                        cc: &cc,
                        bcc: &bcc,
                        subject: &msg.subject,
                        body_text: &msg.body_text,
                        body_html: &msg.body_html,
                        attachments: &out_atts,
                    },
                )
                .await;
                if matches!(smtp_res, SmtpDeliveryOutcome::Sent { .. })
                    && !internal_targets.is_empty()
                {
                    deliver_to_internal_mailboxes(
                        pool,
                        &msg,
                        &to,
                        &cc,
                        &att_rows,
                        &internal_targets,
                    )
                    .await?;
                }
                smtp_res
            }
            None if !has_external && !internal_targets.is_empty() => {
                deliver_to_internal_mailboxes(pool, &msg, &to, &cc, &att_rows, &internal_targets)
                    .await?;
                SmtpDeliveryOutcome::Sent {
                    code: 250,
                    response: "250 2.0.0 Delivered internally to Simca Mail Inbox".to_string(),
                }
            }
            None => SmtpDeliveryOutcome::Failed {
                code: None,
                response:
                    "SMTP server not configured (set SMTP_HOST and SMTP_PORT for Postfix submission)"
                        .to_string(),
            },
        }
    };

    let (next_status, next_folder_id, smtp_code, smtp_resp, next_retry_at, sent_at) = match outcome
    {
        SmtpDeliveryOutcome::Sent { code, response } => (
            "sent",
            sent_folder_id,
            Some(code as i32),
            response,
            None,
            Some(Utc::now()),
        ),
        SmtpDeliveryOutcome::Bounced { code, response } => (
            "bounced",
            msg.folder_id,
            Some(code as i32),
            response,
            None,
            None,
        ),
        SmtpDeliveryOutcome::Failed { code, response } => {
            let exp = u32::try_from(msg.retry_count.clamp(0, 6)).unwrap_or(6);
            let backoff_secs = 30_i64.saturating_mul(1_i64 << exp);
            (
                "failed",
                msg.folder_id,
                code.map(|c| c as i32),
                response,
                Some(Utc::now() + ChronoDuration::seconds(backoff_secs)),
                None,
            )
        }
    };

    let updated = sqlx::query_as::<_, EmailMessageRow>(
        r#"
        UPDATE email_messages
        SET delivery_status = $2,
            folder_id = $3,
            smtp_code = $4,
            smtp_response = $5,
            retry_count = CASE WHEN $2 = 'failed' THEN retry_count + 1 ELSE retry_count END,
            next_retry_at = $6,
            sent_at = COALESCE($7, sent_at),
            updated_at = now()
        WHERE id = $1
        RETURNING id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
                  direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
                  subject, body_html, body_text, is_read, is_starred, is_important, is_pinned,
                  delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
                  sent_at, received_at, created_at, updated_at
        "#,
    )
    .bind(msg.id)
    .bind(next_status)
    .bind(next_folder_id)
    .bind(smtp_code)
    .bind(&smtp_resp)
    .bind(next_retry_at)
    .bind(sent_at)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    sqlx::query(
        "INSERT INTO email_delivery_logs (organization_id, mailbox_id, message_id, direction, status, smtp_code, detail) VALUES ($1, $2, $3, 'outbound', $4, $5, $6)",
    )
    .bind(msg.organization_id)
    .bind(msg.mailbox_id)
    .bind(msg.id)
    .bind(next_status)
    .bind(smtp_code)
    .bind(&smtp_resp)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(updated)
}

#[derive(Debug, Clone)]
struct InternalMailboxTarget {
    mailbox_id: Uuid,
    organization_id: Uuid,
}

async fn resolve_internal_recipients(
    pool: &PgPool,
    to: &[String],
    cc: &[String],
    bcc: &[String],
) -> MailResult<(Vec<InternalMailboxTarget>, bool)> {
    let mut unique_addrs = Vec::new();
    for addr in to.iter().chain(cc.iter()).chain(bcc.iter()) {
        let norm = addr.trim().to_ascii_lowercase();
        if !norm.is_empty() && !unique_addrs.contains(&norm) {
            unique_addrs.push(norm);
        }
    }

    let mut targets: Vec<InternalMailboxTarget> = Vec::new();
    let mut has_external = false;

    for addr in unique_addrs {
        let direct: Option<(Uuid, Uuid)> = sqlx::query_as(
            r#"
            SELECT m.id, m.organization_id
            FROM mailboxes m
            JOIN domains d ON d.id = m.domain_id
            WHERE LOWER(m.email_address) = $1
              AND m.status = 'active'
              AND m.deleted_at IS NULL
              AND d.ownership_verified_at IS NOT NULL
              AND d.deleted_at IS NULL
            "#,
        )
        .bind(&addr)
        .fetch_optional(pool)
        .await
        .map_err(AppError::internal)?;

        let resolved = if let Some(hit) = direct {
            Some(hit)
        } else {
            sqlx::query_as(
                r#"
                SELECT m.id, m.organization_id
                FROM mailbox_aliases a
                JOIN mailboxes m ON m.id = a.target_mailbox_id
                JOIN domains d ON d.id = m.domain_id
                WHERE LOWER(a.alias_address) = $1
                  AND a.status = 'active'
                  AND m.status = 'active'
                  AND m.deleted_at IS NULL
                  AND d.ownership_verified_at IS NOT NULL
                  AND d.deleted_at IS NULL
                "#,
            )
            .bind(&addr)
            .fetch_optional(pool)
            .await
            .map_err(AppError::internal)?
        };

        if let Some((mailbox_id, organization_id)) = resolved {
            if !targets.iter().any(|t| t.mailbox_id == mailbox_id) {
                targets.push(InternalMailboxTarget {
                    mailbox_id,
                    organization_id,
                });
            }
        } else {
            has_external = true;
        }
    }

    Ok((targets, has_external))
}

async fn deliver_to_internal_mailboxes(
    pool: &PgPool,
    msg: &EmailMessageRow,
    to: &[String],
    cc: &[String],
    att_rows: &[EmailAttachmentRow],
    targets: &[InternalMailboxTarget],
) -> MailResult<()> {
    for target in targets {
        let inbox_id =
            folder_id_by_slug(pool, target.organization_id, target.mailbox_id, "inbox").await?;

        let inserted: Option<Uuid> = sqlx::query_scalar(
            r#"
            INSERT INTO email_messages (
                organization_id, mailbox_id, folder_id, message_id_header, in_reply_to,
                direction, sender_address, sender_name, to_recipients, cc_recipients,
                subject, body_html, body_text, is_read, delivery_status, received_at
            )
            VALUES ($1, $2, $3, $4, $5, 'inbound', $6, $7, $8, $9, $10, $11, $12, FALSE, 'delivered', now())
            ON CONFLICT (mailbox_id, message_id_header) DO NOTHING
            RETURNING id
            "#,
        )
        .bind(target.organization_id)
        .bind(target.mailbox_id)
        .bind(inbox_id)
        .bind(&msg.message_id_header)
        .bind(&msg.in_reply_to)
        .bind(&msg.sender_address)
        .bind(&msg.sender_name)
        .bind(serde_json::json!(to))
        .bind(serde_json::json!(cc))
        .bind(&msg.subject)
        .bind(&msg.body_html)
        .bind(&msg.body_text)
        .fetch_optional(pool)
        .await
        .map_err(AppError::internal)?;

        if let Some(inbound_msg_id) = inserted {
            for att in att_rows {
                sqlx::query(
                    r#"
                    INSERT INTO email_attachments (
                        organization_id, mailbox_id, message_id, filename, content_type,
                        size_bytes, storage_key, sha256_hex
                    )
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    "#,
                )
                .bind(target.organization_id)
                .bind(target.mailbox_id)
                .bind(inbound_msg_id)
                .bind(&att.filename)
                .bind(&att.content_type)
                .bind(att.size_bytes)
                .bind(&att.storage_key)
                .bind(&att.sha256_hex)
                .execute(pool)
                .await
                .map_err(AppError::internal)?;
            }

            sqlx::query(
                "INSERT INTO email_delivery_logs (organization_id, mailbox_id, message_id, direction, status, detail) VALUES ($1, $2, $3, 'inbound', 'received', 'Delivered internally to Simca Mail Inbox')",
            )
            .bind(target.organization_id)
            .bind(target.mailbox_id)
            .bind(inbound_msg_id)
            .execute(pool)
            .await
            .map_err(AppError::internal)?;
        }
    }
    Ok(())
}

pub struct InboundMessageInput {
    pub recipient_email: String,
    pub message_id_header: String,
    pub sender_address: String,
    pub sender_name: String,
    pub to: Vec<String>,
    pub cc: Vec<String>,
    pub subject: String,
    pub body_html: String,
    pub body_text: String,
}

pub async fn ingest_inbound_message(
    pool: &PgPool,
    input: InboundMessageInput,
) -> MailResult<Option<EmailMessageRow>> {
    let mbx: Option<(Uuid, Uuid)> = sqlx::query_as(
        r#"
        SELECT m.id, m.organization_id
        FROM mailboxes m
        JOIN domains d ON d.id = m.domain_id
        WHERE LOWER(m.email_address) = LOWER($1)
          AND m.status = 'active'
          AND m.deleted_at IS NULL
          AND d.ownership_verified_at IS NOT NULL
          AND d.deleted_at IS NULL
        "#,
    )
    .bind(input.recipient_email.trim())
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (mailbox_id, organization_id) = mbx.ok_or(AppError::NotFound)?;
    let inbox_id = folder_id_by_slug(pool, organization_id, mailbox_id, "inbox").await?;

    let inserted = sqlx::query_as::<_, EmailMessageRow>(
        r#"
        INSERT INTO email_messages (
            organization_id, mailbox_id, folder_id, message_id_header,
            direction, sender_address, sender_name, to_recipients, cc_recipients,
            subject, body_html, body_text, is_read, delivery_status, received_at
        )
        VALUES ($1, $2, $3, $4, 'inbound', $5, $6, $7, $8, $9, $10, $11, FALSE, 'delivered', now())
        ON CONFLICT (mailbox_id, message_id_header) DO NOTHING
        RETURNING id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
                  direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
                  subject, body_html, body_text, is_read, is_starred, is_important, is_pinned,
                  delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
                  sent_at, received_at, created_at, updated_at
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(inbox_id)
    .bind(input.message_id_header.trim())
    .bind(input.sender_address.trim())
    .bind(input.sender_name.trim())
    .bind(serde_json::json!(input.to))
    .bind(serde_json::json!(input.cc))
    .bind(input.subject.trim())
    .bind(&input.body_html)
    .bind(&input.body_text)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    if let Some(ref msg) = inserted {
        sqlx::query(
            "INSERT INTO email_delivery_logs (organization_id, mailbox_id, message_id, direction, status, detail) VALUES ($1, $2, $3, 'inbound', 'received', 'Delivered to mailbox Inbox')",
        )
        .bind(organization_id)
        .bind(mailbox_id)
        .bind(msg.id)
        .execute(pool)
        .await
        .map_err(AppError::internal)?;
    }

    Ok(inserted)
}

pub async fn update_message_flags(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    message_id: Uuid,
    is_read: Option<bool>,
    is_starred: Option<bool>,
    is_important: Option<bool>,
    is_pinned: Option<bool>,
    move_to_folder: Option<&str>,
) -> MailResult<EmailMessageRow> {
    let target_folder_id = if let Some(slug) = move_to_folder {
        Some(folder_id_by_slug(pool, organization_id, mailbox_id, slug).await?)
    } else {
        None
    };

    sqlx::query_as::<_, EmailMessageRow>(
        r#"
        UPDATE email_messages
        SET is_read = COALESCE($4, is_read),
            is_starred = COALESCE($5, is_starred),
            is_important = COALESCE($6, is_important),
            is_pinned = COALESCE($7, is_pinned),
            folder_id = COALESCE($8, folder_id),
            updated_at = now()
        WHERE id = $1 AND organization_id = $2 AND mailbox_id = $3 AND deleted_at IS NULL
        RETURNING id, organization_id, mailbox_id, folder_id, message_id_header, in_reply_to, thread_id,
                  direction, sender_address, sender_name, to_recipients, cc_recipients, bcc_recipients,
                  subject, body_html, body_text, is_read, is_starred, is_important, is_pinned, is_pinned,
                  delivery_status, smtp_code, smtp_response, retry_count, next_retry_at,
                  sent_at, received_at, created_at, updated_at
        "#,
    )
    .bind(message_id)
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(is_read)
    .bind(is_starred)
    .bind(is_important)
    .bind(is_pinned)
    .bind(target_folder_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)
}

pub async fn bulk_update_messages(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    message_ids: &[Uuid],
    is_read: Option<bool>,
    is_starred: Option<bool>,
    is_important: Option<bool>,
    is_pinned: Option<bool>,
    move_to_folder: Option<&str>,
) -> MailResult<u64> {
    if message_ids.is_empty() {
        return Ok(0);
    }
    let target_folder_id = match move_to_folder {
        Some(slug) => Some(folder_id_by_slug(pool, organization_id, mailbox_id, slug).await?),
        None => None,
    };

    let res = sqlx::query(
        r#"
        UPDATE email_messages
        SET is_read = COALESCE($4, is_read),
            is_starred = COALESCE($5, is_starred),
            is_important = COALESCE($6, is_important),
            is_pinned = COALESCE($7, is_pinned),
            folder_id = COALESCE($8, folder_id),
            updated_at = now()
        WHERE id = ANY($1)
          AND organization_id = $2
          AND mailbox_id = $3
          AND deleted_at IS NULL
        "#,
    )
    .bind(message_ids)
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(is_read)
    .bind(is_starred)
    .bind(is_important)
    .bind(is_pinned)
    .bind(target_folder_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(res.rows_affected())
}

#[derive(Debug, Serialize, FromRow)]
pub struct MailTagRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub mailbox_id: Uuid,
    pub name: String,
    pub color: String,
}

pub async fn create_custom_folder(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    name: &str,
) -> MailResult<MailFolderRow> {
    let clean = name.trim();
    if clean.is_empty() || clean.len() > 48 {
        return Err(AppError::Validation(
            "Folder name must be between 1 and 48 characters.".to_string(),
        ));
    }
    let slug: String = clean
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let row = sqlx::query_as::<_, MailFolderRow>(
        r#"
        INSERT INTO mail_folders (organization_id, mailbox_id, name, slug, folder_type)
        VALUES ($1, $2, $3, $4, 'custom')
        RETURNING id, organization_id, mailbox_id, name, slug, folder_type, 0::bigint AS unread_count
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(clean)
    .bind(slug.trim_matches('-'))
    .fetch_one(pool)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("A folder with this name already exists.".to_string())
        }
        _ => AppError::internal(e),
    })?;
    Ok(row)
}

pub async fn list_tags(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
) -> MailResult<Vec<MailTagRow>> {
    sqlx::query_as::<_, MailTagRow>(
        r#"
        SELECT id, organization_id, mailbox_id, name, color
        FROM mail_tags
        WHERE organization_id = $1 AND mailbox_id = $2
        ORDER BY created_at ASC
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_tag(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    name: &str,
    color: Option<&str>,
) -> MailResult<MailTagRow> {
    let clean = name.trim();
    if clean.is_empty() || clean.len() > 32 {
        return Err(AppError::Validation(
            "Tag name must be between 1 and 32 characters.".to_string(),
        ));
    }
    let hex_color = color
        .map(str::trim)
        .filter(|c| c.starts_with('#') && c.len() == 7)
        .unwrap_or("#2563eb");
    sqlx::query_as::<_, MailTagRow>(
        r#"
        INSERT INTO mail_tags (organization_id, mailbox_id, name, color)
        VALUES ($1, $2, $3, $4)
        RETURNING id, organization_id, mailbox_id, name, color
        "#,
    )
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(clean)
    .bind(hex_color)
    .fetch_one(pool)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("A tag with this name already exists.".to_string())
        }
        _ => AppError::internal(e),
    })
}

pub async fn save_attachment(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    filename: &str,
    content_type: &str,
    bytes: &[u8],
) -> MailResult<EmailAttachmentRow> {
    if bytes.len() > MAX_ATTACHMENT_BYTES {
        return Err(AppError::Validation(
            "Attachment exceeds the 25 MB limit.".to_string(),
        ));
    }
    let clean_mime = content_type.trim().to_lowercase();
    if !ALLOWED_MIME_PREFIXES
        .iter()
        .any(|prefix| clean_mime.starts_with(prefix))
    {
        return Err(AppError::Validation(
            "Unsupported attachment file type.".to_string(),
        ));
    }

    let safe_name: String = filename
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let att_id = Uuid::new_v4();
    let storage_key = format!("{organization_id}/{mailbox_id}/{att_id}-{safe_name}");
    let storage = crate::blob_storage::BlobStorage::from_env();
    storage
        .put_blob(&format!("attachments/{storage_key}"), &clean_mime, bytes)
        .await?;

    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let sha256_hex = hex::encode(hasher.finalize());

    sqlx::query_as::<_, EmailAttachmentRow>(
        r#"
        INSERT INTO email_attachments (
            id, organization_id, mailbox_id, filename, content_type, size_bytes, storage_key, sha256_hex
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING id, organization_id, mailbox_id, message_id, filename, content_type, size_bytes,
                  storage_key, sha256_hex, created_at
        "#,
    )
    .bind(att_id)
    .bind(organization_id)
    .bind(mailbox_id)
    .bind(&safe_name)
    .bind(&clean_mime)
    .bind(bytes.len() as i64)
    .bind(&storage_key)
    .bind(&sha256_hex)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn get_attachment(
    pool: &PgPool,
    organization_id: Uuid,
    mailbox_id: Uuid,
    attachment_id: Uuid,
) -> MailResult<(EmailAttachmentRow, Vec<u8>)> {
    let row = sqlx::query_as::<_, EmailAttachmentRow>(
        r#"
        SELECT id, organization_id, mailbox_id, message_id, filename, content_type, size_bytes,
               storage_key, sha256_hex, created_at
        FROM email_attachments
        WHERE id = $1 AND organization_id = $2 AND mailbox_id = $3
        "#,
    )
    .bind(attachment_id)
    .bind(organization_id)
    .bind(mailbox_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)?;

    let storage = crate::blob_storage::BlobStorage::from_env();
    let bytes = match storage
        .get_blob(&format!("attachments/{}", row.storage_key))
        .await
    {
        Ok(b) => b,
        Err(_) => tokio::fs::read(attachment_storage_dir().join(&row.storage_key))
            .await
            .map_err(AppError::internal)?,
    };
    Ok((row, bytes))
}

pub async fn list_org_delivery_logs(
    pool: &PgPool,
    organization_id: Uuid,
    limit: i64,
) -> MailResult<Vec<EmailDeliveryLogRow>> {
    sqlx::query_as::<_, EmailDeliveryLogRow>(
        r#"
        SELECT id, organization_id, mailbox_id, message_id, direction, status, smtp_code, detail, created_at
        FROM email_delivery_logs
        WHERE organization_id = $1
        ORDER BY created_at DESC
        LIMIT $2
        "#,
    )
    .bind(organization_id)
    .bind(limit.clamp(1, 200))
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn get_org_mail_health(
    pool: &PgPool,
    organization_id: Uuid,
) -> MailResult<OrgMailHealthSummary> {
    sqlx::query_as::<_, OrgMailHealthSummary>(
        r#"
        SELECT
            COUNT(*) FILTER (WHERE direction = 'outbound' AND delivery_status = 'queued') AS queued_count,
            COUNT(*) FILTER (WHERE direction = 'outbound' AND delivery_status = 'sending') AS sending_count,
            COUNT(*) FILTER (WHERE direction = 'outbound' AND delivery_status = 'sent') AS sent_count,
            COUNT(*) FILTER (WHERE direction = 'outbound' AND delivery_status = 'delivered') AS delivered_count,
            COUNT(*) FILTER (WHERE direction = 'outbound' AND delivery_status = 'failed') AS failed_count,
            COUNT(*) FILTER (WHERE direction = 'outbound' AND delivery_status = 'bounced') AS bounced_count,
            COUNT(*) FILTER (WHERE direction = 'inbound') AS inbound_count
        FROM email_messages
        WHERE organization_id = $1 AND deleted_at IS NULL
        "#,
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

/// Recovers outbound messages stuck in `sending` (e.g., after a worker crash)
/// and atomically claims due `queued` / `failed` jobs using `FOR UPDATE SKIP LOCKED`
/// so concurrent workers never deliver the same message twice.
pub async fn claim_due_outbound_messages(
    pool: &PgPool,
    batch_size: i64,
) -> MailResult<Vec<EmailMessageRow>> {
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    // Recover stale 'sending' jobs older than 5 minutes after an unexpected worker crash.
    sqlx::query(
        r#"
        UPDATE email_messages
        SET delivery_status = CASE WHEN retry_count + 1 >= 5 THEN 'bounced' ELSE 'failed' END,
            retry_count = retry_count + 1,
            smtp_response = 'Recovered from stale sending state after worker interruption',
            next_retry_at = CASE WHEN retry_count + 1 >= 5 THEN NULL ELSE now() + interval '30 seconds' END,
            updated_at = now()
        WHERE deleted_at IS NULL
          AND direction = 'outbound'
          AND delivery_status = 'sending'
          AND updated_at < now() - interval '5 minutes'
        "#,
    )
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    let claimed = sqlx::query_as::<_, EmailMessageRow>(
        r#"
        WITH due AS (
            SELECT id
            FROM email_messages
            WHERE deleted_at IS NULL
              AND direction = 'outbound'
              AND delivery_status IN ('queued', 'failed')
              AND retry_count < 5
              AND (next_retry_at IS NULL OR next_retry_at <= now())
            ORDER BY created_at ASC
            LIMIT $1
            FOR UPDATE SKIP LOCKED
        )
        UPDATE email_messages m
        SET delivery_status = 'sending',
            updated_at = now()
        FROM due
        WHERE m.id = due.id
        RETURNING m.id, m.organization_id, m.mailbox_id, m.folder_id, m.message_id_header,
                  m.in_reply_to, m.thread_id, m.direction, m.sender_address, m.sender_name,
                  m.to_recipients, m.cc_recipients, m.bcc_recipients, m.subject,
                  m.body_html, m.body_text, m.is_read, m.is_starred, m.is_important, m.is_pinned,
                  m.delivery_status, m.smtp_code, m.smtp_response, m.retry_count,
                  m.next_retry_at, m.sent_at, m.received_at, m.created_at, m.updated_at
        "#,
    )
    .bind(batch_size.clamp(1, 50))
    .fetch_all(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(claimed)
}

pub async fn process_retry_queue(
    pool: &PgPool,
    smtp_cfg: Option<&SmtpConfig>,
) -> MailResult<usize> {
    let due = claim_due_outbound_messages(pool, 20).await?;

    let mut processed = 0;
    for msg in due {
        let msg_id = msg.id;
        let org_id = msg.organization_id;
        let sent_id = folder_id_by_slug(pool, org_id, msg.mailbox_id, "sent").await?;
        match deliver_queued_message(pool, msg, sent_id, smtp_cfg).await {
            Ok(updated) => {
                tracing::info!(
                    message_id = %msg_id,
                    organization_id = %org_id,
                    status = %updated.delivery_status,
                    smtp_code = ?updated.smtp_code,
                    "processed outbound email job"
                );
            }
            Err(err) => {
                tracing::warn!(
                    message_id = %msg_id,
                    organization_id = %org_id,
                    error = ?err,
                    "outbound email job failed during delivery update"
                );
            }
        }
        processed += 1;
    }
    Ok(processed)
}
