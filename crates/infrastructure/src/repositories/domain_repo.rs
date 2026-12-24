use chrono::{DateTime, Utc};
use serde::Serialize;
use simca_domain::{AppError, DomainResult};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{
    dns::{check_mail_dns_readiness, normalize_custom_domain, verify_txt_ownership},
    security::{generate_opaque_token, hash_token},
};

#[derive(Debug, Serialize, FromRow)]
pub struct DomainRow {
    pub id: Uuid,
    pub organization_id: Uuid,
    pub domain_name: String,
    pub is_primary: bool,
    pub txt_host: String,
    pub txt_token_hint: String,
    pub txt_verification_value: Option<String>,
    pub ownership_verified_at: Option<DateTime<Utc>>,
    pub verification_attempts: i32,
    pub token_expires_at: DateTime<Utc>,
    pub mx_ready: bool,
    pub spf_ready: bool,
    pub dkim_ready: bool,
    pub dmarc_ready: bool,
    pub mail_enabled: bool,
    pub dns_status_details: serde_json::Value,
    pub last_dns_check_at: Option<DateTime<Utc>>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub dkim_selector: Option<String>,
    pub dkim_public_key_txt: Option<String>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OnboardingProgressRow {
    pub organization_id: Uuid,
    pub current_state: String,
    pub hosting_configured: bool,
    pub users_step_completed: bool,
    pub groups_step_completed: bool,
    pub migration_skipped: bool,
    pub step_statuses: serde_json::Value,
    pub completed_at: Option<DateTime<Utc>>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Serialize)]
pub struct ProvisioningEligibility {
    pub provisioning_enabled: bool,
    pub blocking_reasons: Vec<String>,
    pub verified_domains_count: i64,
    pub mail_ready_domains_count: i64,
}

#[derive(Debug, Serialize)]
pub struct AddDomainResult {
    pub domain: DomainRow,
    pub txt_verification_value: String,
}

pub async fn get_or_init_onboarding(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<OnboardingProgressRow> {
    sqlx::query(
        r#"
        INSERT INTO organization_onboarding_progress (organization_id)
        VALUES ($1)
        ON CONFLICT (organization_id) DO NOTHING
        "#,
    )
    .bind(organization_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    recalculate_onboarding_steps(pool, organization_id).await
}

pub async fn recalculate_onboarding_steps(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<OnboardingProgressRow> {
    let eligibility = evaluate_provisioning_eligibility(pool, organization_id).await?;
    let (domain_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM domains WHERE organization_id = $1 AND deleted_at IS NULL",
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    let (member_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM organization_memberships WHERE organization_id = $1")
            .bind(organization_id)
            .fetch_one(pool)
            .await
            .map_err(AppError::internal)?;

    let (mailbox_count,): (i64,) = sqlx::query_as(
        "SELECT COUNT(*) FROM mailboxes WHERE organization_id = $1 AND deleted_at IS NULL",
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    let (group_count,): (i64,) =
        sqlx::query_as("SELECT COUNT(*) FROM distribution_groups WHERE organization_id = $1")
            .bind(organization_id)
            .fetch_one(pool)
            .await
            .map_err(AppError::internal)?;

    let (completed_mig, active_mig): (i64, i64) = sqlx::query_as(
        r#"
        SELECT
            COUNT(*) FILTER (WHERE status = 'completed'),
            COUNT(*) FILTER (WHERE status IN ('pending', 'running'))
        FROM migration_jobs
        WHERE organization_id = $1
        "#,
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    let current = sqlx::query_as::<_, OnboardingProgressRow>(
        r#"
        SELECT organization_id, current_state, hosting_configured, users_step_completed,
               groups_step_completed, migration_skipped, step_statuses, completed_at, updated_at
        FROM organization_onboarding_progress
        WHERE organization_id = $1
        "#,
    )
    .bind(organization_id)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    let hosting_status = if eligibility.verified_domains_count > 0 {
        "COMPLETED"
    } else if domain_count > 0 {
        "IN_PROGRESS"
    } else {
        "NOT_STARTED"
    };

    let users_status = if hosting_status != "COMPLETED" {
        "BLOCKED"
    } else if mailbox_count > 0 || member_count > 1 || current.users_step_completed {
        "COMPLETED"
    } else {
        "NOT_STARTED"
    };

    let groups_status = if group_count > 0 {
        "COMPLETED"
    } else if current.groups_step_completed {
        "SKIPPED"
    } else {
        "NOT_STARTED"
    };

    let dns_status = if hosting_status != "COMPLETED" {
        "BLOCKED"
    } else if eligibility.mail_ready_domains_count > 0 {
        "COMPLETED"
    } else {
        "IN_PROGRESS"
    };

    let migration_status = if completed_mig > 0 {
        "COMPLETED"
    } else if active_mig > 0 {
        "IN_PROGRESS"
    } else if current.migration_skipped {
        "SKIPPED"
    } else {
        "NOT_STARTED"
    };

    let access_status = if !eligibility.provisioning_enabled {
        "BLOCKED"
    } else if mailbox_count > 0 {
        "COMPLETED"
    } else {
        "NOT_STARTED"
    };

    let all_set_status = if current.completed_at.is_some() && eligibility.provisioning_enabled {
        "COMPLETED"
    } else if eligibility.provisioning_enabled {
        "NOT_STARTED"
    } else {
        "BLOCKED"
    };

    let statuses = serde_json::json!({
        "HOSTING": hosting_status,
        "SETUP_USERS": users_status,
        "SETUP_GROUPS": groups_status,
        "DNS_MAPPING": dns_status,
        "EMAIL_MIGRATION": migration_status,
        "EMAIL_ACCESS": access_status,
        "YOU_ARE_ALL_SET": all_set_status,
    });

    sqlx::query_as::<_, OnboardingProgressRow>(
        r#"
        UPDATE organization_onboarding_progress
        SET step_statuses = $2,
            hosting_configured = $3,
            updated_at = now()
        WHERE organization_id = $1
        RETURNING organization_id, current_state, hosting_configured, users_step_completed,
                  groups_step_completed, migration_skipped, step_statuses, completed_at, updated_at
        "#,
    )
    .bind(organization_id)
    .bind(statuses)
    .bind(hosting_status == "COMPLETED")
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn skip_optional_onboarding_step(
    pool: &PgPool,
    organization_id: Uuid,
    step: &str,
) -> DomainResult<OnboardingProgressRow> {
    match step {
        "SETUP_GROUPS" => {
            sqlx::query(
                "UPDATE organization_onboarding_progress SET groups_step_completed = TRUE, updated_at = now() WHERE organization_id = $1",
            )
            .bind(organization_id)
            .execute(pool)
            .await
            .map_err(AppError::internal)?;
        }
        "EMAIL_MIGRATION" => {
            sqlx::query(
                "UPDATE organization_onboarding_progress SET migration_skipped = TRUE, updated_at = now() WHERE organization_id = $1",
            )
            .bind(organization_id)
            .execute(pool)
            .await
            .map_err(AppError::internal)?;
        }
        _ => {
            return Err(AppError::Validation(
                "Only SETUP_GROUPS and EMAIL_MIGRATION can be skipped.".to_string(),
            ))
        }
    }
    recalculate_onboarding_steps(pool, organization_id).await
}

pub async fn complete_onboarding(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<OnboardingProgressRow> {
    let eligibility = evaluate_provisioning_eligibility(pool, organization_id).await?;
    if !eligibility.provisioning_enabled {
        return Err(AppError::Validation(format!(
            "Cannot complete setup yet: {}",
            eligibility.blocking_reasons.join(" ")
        )));
    }

    sqlx::query(
        r#"
        UPDATE organization_onboarding_progress
        SET current_state = 'COMPLETED',
            completed_at = COALESCE(completed_at, now()),
            updated_at = now()
        WHERE organization_id = $1
        "#,
    )
    .bind(organization_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    recalculate_onboarding_steps(pool, organization_id).await
}

fn generate_txt_verification_parts() -> (String, String, String) {
    let raw_token = format!("simca-verify={}", generate_opaque_token());
    let token_hash = hash_token(&raw_token);
    let hint = format!(
        "{}...{}",
        &raw_token[..18],
        &raw_token[raw_token.len() - 6..]
    );
    (raw_token, token_hash, hint)
}

async fn generate_dkim_keypair() -> DomainResult<(String, String)> {
    let priv_out = tokio::process::Command::new("openssl")
        .args(["genrsa", "1024"])
        .output()
        .await
        .map_err(AppError::internal)?;
    if !priv_out.status.success() {
        return Err(AppError::internal(std::io::Error::other(
            "failed to generate DKIM RSA private key",
        )));
    }
    let priv_pem = String::from_utf8_lossy(&priv_out.stdout).to_string();

    use tokio::io::AsyncWriteExt;
    let mut child = tokio::process::Command::new("openssl")
        .args(["rsa", "-pubout", "-outform", "DER"])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(AppError::internal)?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(&priv_out.stdout)
            .await
            .map_err(AppError::internal)?;
    }
    let pub_out = child.wait_with_output().await.map_err(AppError::internal)?;
    if !pub_out.status.success() {
        return Err(AppError::internal(std::io::Error::other(
            "failed to derive DKIM RSA public key",
        )));
    }

    let mut b64_child = tokio::process::Command::new("base64")
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .map_err(AppError::internal)?;
    if let Some(mut stdin) = b64_child.stdin.take() {
        stdin
            .write_all(&pub_out.stdout)
            .await
            .map_err(AppError::internal)?;
    }
    let b64_out = b64_child
        .wait_with_output()
        .await
        .map_err(AppError::internal)?;
    let pub_b64: String = String::from_utf8_lossy(&b64_out.stdout)
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();

    Ok((format!("v=DKIM1; k=rsa; p={pub_b64}"), priv_pem))
}

pub async fn list_org_domains(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<Vec<DomainRow>> {
    let mut rows = sqlx::query_as::<_, DomainRow>(
        r#"
        SELECT d.id, d.organization_id, d.domain_name, d.is_primary, d.txt_host, d.txt_token_hint,
               d.txt_verification_value, d.ownership_verified_at, d.verification_attempts, d.token_expires_at,
               d.mx_ready, d.spf_ready, d.dkim_ready, d.dmarc_ready, d.mail_enabled,
               d.dns_status_details, d.last_dns_check_at, d.status, d.created_at,
               dk.selector AS dkim_selector, dk.public_key_txt AS dkim_public_key_txt
        FROM domains d
        LEFT JOIN LATERAL (
            SELECT selector, public_key_txt
            FROM dkim_keys
            WHERE domain_id = d.id AND is_active = TRUE
            ORDER BY created_at DESC
            LIMIT 1
        ) dk ON TRUE
        WHERE d.organization_id = $1 AND d.deleted_at IS NULL
        ORDER BY d.is_primary DESC, d.created_at ASC
        "#,
    )
    .bind(organization_id)
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)?;

    for domain in &mut rows {
        let needs_real_dkim = domain
            .dkim_public_key_txt
            .as_deref()
            .map(|v| v.contains("PENDING_KEY_GENERATION_"))
            .unwrap_or(true);
        if needs_real_dkim {
            let (public_key_txt, priv_pem) = generate_dkim_keypair().await?;
            let selector = domain
                .dkim_selector
                .clone()
                .unwrap_or_else(|| "simca".to_string());
            let updated = sqlx::query(
                r#"
                UPDATE dkim_keys
                SET public_key_txt = $3,
                    encrypted_private_key = $4
                WHERE organization_id = $1 AND domain_id = $2 AND is_active = TRUE
                "#,
            )
            .bind(organization_id)
            .bind(domain.id)
            .bind(&public_key_txt)
            .bind(&priv_pem)
            .execute(pool)
            .await
            .map_err(AppError::internal)?;

            if updated.rows_affected() == 0 {
                sqlx::query(
                    r#"
                    INSERT INTO dkim_keys (organization_id, domain_id, selector, public_key_txt, encrypted_private_key)
                    VALUES ($1, $2, $3, $4, $5)
                    "#,
                )
                .bind(organization_id)
                .bind(domain.id)
                .bind(&selector)
                .bind(&public_key_txt)
                .bind(&priv_pem)
                .execute(pool)
                .await
                .map_err(AppError::internal)?;
            }

            domain.dkim_selector = Some(selector);
            domain.dkim_public_key_txt = Some(public_key_txt);
        }
    }

    Ok(rows)
}

pub async fn add_custom_domain(
    pool: &PgPool,
    organization_id: Uuid,
    raw_domain: &str,
    is_primary: bool,
) -> DomainResult<AddDomainResult> {
    let domain_name =
        normalize_custom_domain(raw_domain).map_err(|msg| AppError::Validation(msg.to_string()))?;

    let (raw_token, token_hash, hint) = generate_txt_verification_parts();
    let txt_host = format!("_simca-verify.{domain_name}");

    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    if is_primary {
        sqlx::query("UPDATE domains SET is_primary = FALSE WHERE organization_id = $1")
            .bind(organization_id)
            .execute(&mut *tx)
            .await
            .map_err(AppError::internal)?;
    }

    let mut domain = sqlx::query_as::<_, DomainRow>(
        r#"
        INSERT INTO domains (
            organization_id, domain_name, is_primary, txt_token_hash, txt_token_hint,
            txt_verification_value, txt_host
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id, organization_id, domain_name, is_primary, txt_host, txt_token_hint,
                  txt_verification_value, ownership_verified_at, verification_attempts, token_expires_at,
                  mx_ready, spf_ready, dkim_ready, dmarc_ready, mail_enabled,
                  dns_status_details, last_dns_check_at, status, created_at,
                  NULL::text AS dkim_selector, NULL::text AS dkim_public_key_txt
        "#,
    )
    .bind(organization_id)
    .bind(&domain_name)
    .bind(is_primary)
    .bind(&token_hash)
    .bind(&hint)
    .bind(&raw_token)
    .bind(&txt_host)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("this domain is already registered on Simca Mail".to_string())
        }
        _ => AppError::internal(e),
    })?;

    // Generate real RSA DKIM keypair and persist public/private key material
    let (dkim_public_key_txt, dkim_private_pem) = generate_dkim_keypair().await?;
    sqlx::query(
        r#"
        INSERT INTO dkim_keys (organization_id, domain_id, selector, public_key_txt, encrypted_private_key)
        VALUES ($1, $2, 'simca', $3, $4)
        "#,
    )
    .bind(organization_id)
    .bind(domain.id)
    .bind(&dkim_public_key_txt)
    .bind(&dkim_private_pem)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;
    domain.dkim_selector = Some("simca".to_string());
    domain.dkim_public_key_txt = Some(dkim_public_key_txt);

    sqlx::query(
        r#"
        INSERT INTO organization_onboarding_progress (organization_id, current_state)
        VALUES ($1, 'DOMAIN_ADDED')
        ON CONFLICT (organization_id) DO UPDATE
        SET current_state = CASE
            WHEN organization_onboarding_progress.current_state = 'NOT_STARTED' THEN 'DOMAIN_ADDED'
            ELSE organization_onboarding_progress.current_state
        END,
        updated_at = now()
        "#,
    )
    .bind(organization_id)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;

    Ok(AddDomainResult {
        domain,
        txt_verification_value: raw_token,
    })
}

pub async fn verify_domain_txt(
    pool: &PgPool,
    organization_id: Uuid,
    domain_id: Uuid,
    supplied_token: Option<&str>,
) -> DomainResult<(DomainRow, serde_json::Value)> {
    let row: Option<(String, String, DateTime<Utc>)> = sqlx::query_as(
        r#"
        SELECT domain_name, txt_token_hash, token_expires_at
        FROM domains
        WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
        "#,
    )
    .bind(domain_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (domain_name, txt_token_hash, expires_at) = row.ok_or(AppError::NotFound)?;
    if Utc::now() > expires_at {
        return Err(AppError::Validation(
            "Verification token has expired; rotate the token and update DNS.".to_string(),
        ));
    }

    // Perform real public DNS TXT lookup; if a caller supplies the token to check against public DNS,
    // verify its SHA-256 hash matches txt_token_hash first so arbitrary strings are never accepted.
    let mut verified = false;
    let mut lookup_json = serde_json::json!({ "status": "pending_propagation" });

    if let Some(raw) = supplied_token {
        if hash_token(raw) != txt_token_hash {
            return Err(AppError::Validation(
                "Invalid verification token.".to_string(),
            ));
        }
        let res = verify_txt_ownership(&domain_name, raw).await;
        verified = res.matched;
        lookup_json = serde_json::to_value(&res).map_err(AppError::internal)?;
    } else {
        // Query public DNS TXT records directly (1.1.1.1 -> 8.8.8.8 fallback) and hash each candidate
        // against stored txt_token_hash without ever comparing against txt_token_hint or logging secrets.
        let host = format!("_simca-verify.{domain_name}");
        let (resolver_used, dns_res) =
            crate::dns::query_public_txt_records(&host, std::time::Duration::from_secs(5)).await;

        let (record_count, status) = match dns_res {
            Ok(records) => {
                let count = records.len();
                for rec in &records {
                    if hash_token(rec.trim()) == txt_token_hash {
                        verified = true;
                        break;
                    }
                }
                let st = if verified {
                    "verified"
                } else if records.is_empty() {
                    "pending_propagation"
                } else {
                    "incorrect"
                };
                lookup_json = serde_json::json!({
                    "records": records,
                    "matched": verified,
                    "status": st,
                    "resolver": resolver_used
                });
                (count, st)
            }
            Err("dns_timeout") => {
                lookup_json = serde_json::json!({
                    "records": [],
                    "matched": false,
                    "status": "timeout",
                    "resolver": resolver_used
                });
                (0, "timeout")
            }
            Err(_) => {
                lookup_json = serde_json::json!({
                    "records": [],
                    "matched": false,
                    "status": "dns_error",
                    "resolver": resolver_used
                });
                (0, "dns_error")
            }
        };

        tracing::info!(
            host = %host,
            resolver = %resolver_used,
            record_count = record_count,
            matched = verified,
            result = %status,
            "domain TXT ownership lookup completed"
        );
    }

    let updated = sqlx::query_as::<_, DomainRow>(
        r#"
        UPDATE domains
        SET verification_attempts = verification_attempts + 1,
            ownership_verified_at = CASE WHEN $3 THEN COALESCE(ownership_verified_at, now()) ELSE ownership_verified_at END,
            last_dns_check_at = now(),
            dns_status_details = dns_status_details || jsonb_build_object('txt', $4),
            updated_at = now()
        WHERE id = $1 AND organization_id = $2
        RETURNING id, organization_id, domain_name, is_primary, txt_host, txt_token_hint,
                  txt_verification_value, ownership_verified_at, verification_attempts, token_expires_at,
                  mx_ready, spf_ready, dkim_ready, dmarc_ready, mail_enabled,
                  dns_status_details, last_dns_check_at, status, created_at,
                  (SELECT selector FROM dkim_keys WHERE domain_id = domains.id AND is_active = TRUE ORDER BY created_at DESC LIMIT 1) AS dkim_selector,
                  (SELECT public_key_txt FROM dkim_keys WHERE domain_id = domains.id AND is_active = TRUE ORDER BY created_at DESC LIMIT 1) AS dkim_public_key_txt
        "#,
    )
    .bind(domain_id)
    .bind(organization_id)
    .bind(verified)
    .bind(&lookup_json)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    if verified {
        sqlx::query(
            r#"
            UPDATE organization_onboarding_progress
            SET current_state = 'DOMAIN_VERIFIED', updated_at = now()
            WHERE organization_id = $1 AND current_state IN ('NOT_STARTED', 'DOMAIN_ADDED')
            "#,
        )
        .bind(organization_id)
        .execute(pool)
        .await
        .map_err(AppError::internal)?;
    }

    Ok((updated, lookup_json))
}

pub async fn check_domain_dns_readiness(
    pool: &PgPool,
    organization_id: Uuid,
    domain_id: Uuid,
) -> DomainResult<DomainRow> {
    let row: Option<(String, Option<DateTime<Utc>>)> = sqlx::query_as(
        r#"
        SELECT domain_name, ownership_verified_at
        FROM domains
        WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
        "#,
    )
    .bind(domain_id)
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    let (domain_name, ownership_verified_at) = row.ok_or(AppError::NotFound)?;
    let (mx, spf, dkim, dmarc) = check_mail_dns_readiness(&domain_name, "simca").await;
    let mail_enabled = ownership_verified_at.is_some()
        && mx.matched
        && spf.matched
        && dkim.matched
        && dmarc.matched;

    let details = serde_json::json!({
        "mx": mx,
        "spf": spf,
        "dkim": dkim,
        "dmarc": dmarc,
    });

    let updated = sqlx::query_as::<_, DomainRow>(
        r#"
        UPDATE domains
        SET mx_ready = $3,
            spf_ready = $4,
            dkim_ready = $5,
            dmarc_ready = $6,
            mail_enabled = $7,
            dns_status_details = dns_status_details || $8,
            last_dns_check_at = now(),
            updated_at = now()
        WHERE id = $1 AND organization_id = $2
        RETURNING id, organization_id, domain_name, is_primary, txt_host, txt_token_hint,
                  txt_verification_value, ownership_verified_at, verification_attempts, token_expires_at,
                  mx_ready, spf_ready, dkim_ready, dmarc_ready, mail_enabled,
                  dns_status_details, last_dns_check_at, status, created_at,
                  (SELECT selector FROM dkim_keys WHERE domain_id = domains.id AND is_active = TRUE ORDER BY created_at DESC LIMIT 1) AS dkim_selector,
                  (SELECT public_key_txt FROM dkim_keys WHERE domain_id = domains.id AND is_active = TRUE ORDER BY created_at DESC LIMIT 1) AS dkim_public_key_txt
        "#,
    )
    .bind(domain_id)
    .bind(organization_id)
    .bind(mx.matched)
    .bind(spf.matched)
    .bind(dkim.matched)
    .bind(dmarc.matched)
    .bind(mail_enabled)
    .bind(details)
    .fetch_one(pool)
    .await
    .map_err(AppError::internal)?;

    Ok(updated)
}

/// Authoritative backend evaluation of EMAIL_PROVISIONING_ENABLED.
pub async fn evaluate_provisioning_eligibility(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<ProvisioningEligibility> {
    let org_fut = sqlx::query_as::<_, (String,)>(
        "SELECT status FROM organizations WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(organization_id)
    .fetch_optional(pool);

    let sub_fut = sqlx::query_as::<_, (String,)>(
        "SELECT status FROM organization_subscriptions WHERE organization_id = $1",
    )
    .bind(organization_id)
    .fetch_optional(pool);

    let dom_fut = sqlx::query_as::<_, (i64, i64)>(
        r#"
        SELECT
            COUNT(*) FILTER (WHERE ownership_verified_at IS NOT NULL),
            COUNT(*) FILTER (WHERE mail_enabled = TRUE AND status = 'active')
        FROM domains
        WHERE organization_id = $1 AND deleted_at IS NULL
        "#,
    )
    .bind(organization_id)
    .fetch_one(pool);

    let (org_opt, sub_status, (verified_count, mail_ready_count)) =
        tokio::try_join!(org_fut, sub_fut, dom_fut).map_err(AppError::internal)?;
    let org_status = org_opt.ok_or(AppError::NotFound)?;

    let mut reasons = Vec::new();
    if org_status.0 == "suspended" || org_status.0 == "restricted" {
        reasons.push("Organization is suspended or restricted.".to_string());
    }
    if let Some((st,)) = sub_status {
        if !matches!(st.as_str(), "trialing" | "active" | "past_due") {
            reasons.push("Subscription is inactive or expired.".to_string());
        }
    }
    if verified_count == 0 {
        reasons.push("No domain has completed DNS TXT ownership verification.".to_string());
    }
    if mail_ready_count == 0 {
        reasons.push("MX, SPF, DKIM, and DMARC readiness checks have not passed yet.".to_string());
    }

    let enabled = reasons.is_empty();
    if enabled {
        sqlx::query(
            r#"
            UPDATE organization_onboarding_progress
            SET current_state = 'PROVISIONING_ENABLED', updated_at = now()
            WHERE organization_id = $1 AND current_state IN ('NOT_STARTED', 'DOMAIN_ADDED', 'DOMAIN_VERIFIED', 'HOSTING_CONFIGURED', 'USERS_SETUP', 'GROUPS_SETUP', 'DNS_READY')
            "#,
        )
        .bind(organization_id)
        .execute(pool)
        .await
        .map_err(AppError::internal)?;
    }

    Ok(ProvisioningEligibility {
        provisioning_enabled: enabled,
        blocking_reasons: reasons,
        verified_domains_count: verified_count,
        mail_ready_domains_count: mail_ready_count,
    })
}
