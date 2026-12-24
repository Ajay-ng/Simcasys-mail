use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use simca_domain::{AppError, DomainResult};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct SubscriptionPlanRow {
    pub id: Uuid,
    pub code: String,
    pub name: String,
    pub description: String,
    pub monthly_price_cents: i64,
    pub yearly_price_cents: i64,
    pub per_user_pricing: bool,
    pub max_mailboxes: i32,
    pub pooled_storage_bytes: i64,
    pub per_mailbox_storage_bytes: Option<i64>,
    pub max_aliases_per_mailbox: i32,
    pub max_distribution_groups: i32,
    pub max_employees: i32,
    pub migration_enabled: bool,
    pub support_tier: String,
    pub features: serde_json::Value,
    pub is_active: bool,
    pub is_public: bool,
    pub trial_days: i32,
    pub version: i64,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub struct CreatePlanInput {
    pub code: String,
    pub name: String,
    pub description: String,
    pub monthly_price_cents: i64,
    pub yearly_price_cents: i64,
    pub per_user_pricing: bool,
    pub max_mailboxes: i32,
    pub pooled_storage_bytes: i64,
    pub per_mailbox_storage_bytes: Option<i64>,
    pub max_aliases_per_mailbox: i32,
    pub max_distribution_groups: i32,
    pub max_employees: i32,
    pub migration_enabled: bool,
    pub support_tier: String,
    pub features: Vec<String>,
    pub is_active: bool,
    pub is_public: bool,
    pub trial_days: i32,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePlanInput {
    pub name: Option<String>,
    pub description: Option<String>,
    pub monthly_price_cents: Option<i64>,
    pub yearly_price_cents: Option<i64>,
    pub per_user_pricing: Option<bool>,
    pub max_mailboxes: Option<i32>,
    pub pooled_storage_bytes: Option<i64>,
    pub per_mailbox_storage_bytes: Option<Option<i64>>,
    pub max_aliases_per_mailbox: Option<i32>,
    pub max_distribution_groups: Option<i32>,
    pub max_employees: Option<i32>,
    pub migration_enabled: Option<bool>,
    pub support_tier: Option<String>,
    pub features: Option<Vec<String>>,
    pub is_active: Option<bool>,
    pub is_public: Option<bool>,
    pub trial_days: Option<i32>,
}

#[derive(Debug, Serialize, FromRow)]
pub struct OrgSubscriptionSummary {
    pub organization_id: Uuid,
    pub plan_id: Uuid,
    pub plan_code: String,
    pub plan_name: String,
    pub billing_cycle: String,
    pub status: String,
    pub agreed_monthly_cents: i64,
    pub agreed_yearly_cents: i64,
    pub effective_pooled_storage_bytes: i64,
    pub effective_per_mailbox_storage_bytes: Option<i64>,
    pub pooled_storage_used_bytes: i64,
    pub max_mailboxes: i32,
    pub max_aliases_per_mailbox: i32,
    pub max_distribution_groups: i32,
    pub max_employees: i32,
    pub migration_enabled: bool,
    pub support_tier: String,
    pub plan_version: i64,
    pub current_period_end: DateTime<Utc>,
}

pub async fn list_public_plans(pool: &PgPool) -> DomainResult<Vec<SubscriptionPlanRow>> {
    sqlx::query_as::<_, SubscriptionPlanRow>(
        r#"
        SELECT id, code, name, description, monthly_price_cents, yearly_price_cents,
               per_user_pricing, max_mailboxes, pooled_storage_bytes, per_mailbox_storage_bytes,
               max_aliases_per_mailbox, max_distribution_groups, max_employees,
               migration_enabled, support_tier, features, is_active, is_public,
               trial_days, version, updated_at
        FROM subscription_plans
        WHERE is_active = TRUE AND is_public = TRUE
        ORDER BY monthly_price_cents ASC, max_mailboxes ASC
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn list_all_plans(pool: &PgPool) -> DomainResult<Vec<SubscriptionPlanRow>> {
    sqlx::query_as::<_, SubscriptionPlanRow>(
        r#"
        SELECT id, code, name, description, monthly_price_cents, yearly_price_cents,
               per_user_pricing, max_mailboxes, pooled_storage_bytes, per_mailbox_storage_bytes,
               max_aliases_per_mailbox, max_distribution_groups, max_employees,
               migration_enabled, support_tier, features, is_active, is_public,
               trial_days, version, updated_at
        FROM subscription_plans
        ORDER BY created_at ASC
        "#,
    )
    .fetch_all(pool)
    .await
    .map_err(AppError::internal)
}

pub async fn create_plan(
    pool: &PgPool,
    input: CreatePlanInput,
) -> DomainResult<SubscriptionPlanRow> {
    let features_json = serde_json::to_value(&input.features).map_err(AppError::internal)?;
    sqlx::query_as::<_, SubscriptionPlanRow>(
        r#"
        INSERT INTO subscription_plans (
            code, name, description, monthly_price_cents, yearly_price_cents,
            per_user_pricing, max_mailboxes, pooled_storage_bytes, per_mailbox_storage_bytes,
            max_aliases_per_mailbox, max_distribution_groups, max_employees,
            migration_enabled, support_tier, features, is_active, is_public, trial_days
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18)
        RETURNING id, code, name, description, monthly_price_cents, yearly_price_cents,
                  per_user_pricing, max_mailboxes, pooled_storage_bytes, per_mailbox_storage_bytes,
                  max_aliases_per_mailbox, max_distribution_groups, max_employees,
                  migration_enabled, support_tier, features, is_active, is_public,
                  trial_days, version, updated_at
        "#,
    )
    .bind(input.code.trim().to_lowercase())
    .bind(input.name.trim())
    .bind(input.description.trim())
    .bind(input.monthly_price_cents)
    .bind(input.yearly_price_cents)
    .bind(input.per_user_pricing)
    .bind(input.max_mailboxes)
    .bind(input.pooled_storage_bytes)
    .bind(input.per_mailbox_storage_bytes)
    .bind(input.max_aliases_per_mailbox)
    .bind(input.max_distribution_groups)
    .bind(input.max_employees)
    .bind(input.migration_enabled)
    .bind(input.support_tier.trim())
    .bind(features_json)
    .bind(input.is_active)
    .bind(input.is_public)
    .bind(input.trial_days)
    .fetch_one(pool)
    .await
    .map_err(|e| match &e {
        sqlx::Error::Database(db) if db.is_unique_violation() => {
            AppError::Conflict("plan code already exists".to_string())
        }
        _ => AppError::internal(e),
    })
}

pub async fn update_plan(
    pool: &PgPool,
    plan_id: Uuid,
    input: UpdatePlanInput,
) -> DomainResult<SubscriptionPlanRow> {
    let mut tx = pool.begin().await.map_err(AppError::internal)?;

    let existing = sqlx::query_as::<_, SubscriptionPlanRow>(
        r#"
        SELECT id, code, name, description, monthly_price_cents, yearly_price_cents,
               per_user_pricing, max_mailboxes, pooled_storage_bytes, per_mailbox_storage_bytes,
               max_aliases_per_mailbox, max_distribution_groups, max_employees,
               migration_enabled, support_tier, features, is_active, is_public,
               trial_days, version, updated_at
        FROM subscription_plans
        WHERE id = $1
        FOR UPDATE
        "#,
    )
    .bind(plan_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)?;

    let features_json = match input.features {
        Some(f) => serde_json::to_value(f).map_err(AppError::internal)?,
        None => existing.features,
    };

    let updated = sqlx::query_as::<_, SubscriptionPlanRow>(
        r#"
        UPDATE subscription_plans
        SET name = $2,
            description = $3,
            monthly_price_cents = $4,
            yearly_price_cents = $5,
            per_user_pricing = $6,
            max_mailboxes = $7,
            pooled_storage_bytes = $8,
            per_mailbox_storage_bytes = $9,
            max_aliases_per_mailbox = $10,
            max_distribution_groups = $11,
            max_employees = $12,
            migration_enabled = $13,
            support_tier = $14,
            features = $15,
            is_active = $16,
            is_public = $17,
            trial_days = $18,
            version = version + 1,
            updated_at = now()
        WHERE id = $1
        RETURNING id, code, name, description, monthly_price_cents, yearly_price_cents,
                  per_user_pricing, max_mailboxes, pooled_storage_bytes, per_mailbox_storage_bytes,
                  max_aliases_per_mailbox, max_distribution_groups, max_employees,
                  migration_enabled, support_tier, features, is_active, is_public,
                  trial_days, version, updated_at
        "#,
    )
    .bind(plan_id)
    .bind(input.name.unwrap_or(existing.name))
    .bind(input.description.unwrap_or(existing.description))
    .bind(
        input
            .monthly_price_cents
            .unwrap_or(existing.monthly_price_cents),
    )
    .bind(
        input
            .yearly_price_cents
            .unwrap_or(existing.yearly_price_cents),
    )
    .bind(input.per_user_pricing.unwrap_or(existing.per_user_pricing))
    .bind(input.max_mailboxes.unwrap_or(existing.max_mailboxes))
    .bind(
        input
            .pooled_storage_bytes
            .unwrap_or(existing.pooled_storage_bytes),
    )
    .bind(
        input
            .per_mailbox_storage_bytes
            .unwrap_or(existing.per_mailbox_storage_bytes),
    )
    .bind(
        input
            .max_aliases_per_mailbox
            .unwrap_or(existing.max_aliases_per_mailbox),
    )
    .bind(
        input
            .max_distribution_groups
            .unwrap_or(existing.max_distribution_groups),
    )
    .bind(input.max_employees.unwrap_or(existing.max_employees))
    .bind(
        input
            .migration_enabled
            .unwrap_or(existing.migration_enabled),
    )
    .bind(input.support_tier.unwrap_or(existing.support_tier))
    .bind(features_json)
    .bind(input.is_active.unwrap_or(existing.is_active))
    .bind(input.is_public.unwrap_or(existing.is_public))
    .bind(input.trial_days.unwrap_or(existing.trial_days))
    .fetch_one(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    // Synchronize effective storage entitlements for active/trialing subscriptions on this plan
    // WITHOUT silently altering their agreed billing price.
    sqlx::query(
        r#"
        UPDATE organization_subscriptions
        SET effective_pooled_storage_bytes = $2,
            effective_per_mailbox_storage_bytes = $3,
            updated_at = now()
        WHERE plan_id = $1 AND status IN ('trialing', 'active')
        "#,
    )
    .bind(plan_id)
    .bind(updated.pooled_storage_bytes)
    .bind(updated.per_mailbox_storage_bytes)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    sqlx::query(
        r#"
        UPDATE organizations o
        SET pooled_storage_quota_bytes = $2,
            updated_at = now()
        FROM organization_subscriptions s
        WHERE s.organization_id = o.id
          AND s.plan_id = $1
          AND s.status IN ('trialing', 'active')
        "#,
    )
    .bind(plan_id)
    .bind(updated.pooled_storage_bytes)
    .execute(&mut *tx)
    .await
    .map_err(AppError::internal)?;

    tx.commit().await.map_err(AppError::internal)?;
    Ok(updated)
}

pub async fn get_or_provision_org_subscription(
    pool: &PgPool,
    organization_id: Uuid,
) -> DomainResult<OrgSubscriptionSummary> {
    let existing = sqlx::query_as::<_, OrgSubscriptionSummary>(
        r#"
        SELECT
            s.organization_id,
            s.plan_id,
            p.code AS plan_code,
            p.name AS plan_name,
            s.billing_cycle,
            s.status,
            s.agreed_monthly_cents,
            s.agreed_yearly_cents,
            s.effective_pooled_storage_bytes,
            s.effective_per_mailbox_storage_bytes,
            o.pooled_storage_used_bytes,
            p.max_mailboxes,
            p.max_aliases_per_mailbox,
            p.max_distribution_groups,
            p.max_employees,
            p.migration_enabled,
            p.support_tier,
            p.version AS plan_version,
            s.current_period_end
        FROM organization_subscriptions s
        JOIN subscription_plans p ON p.id = s.plan_id
        JOIN organizations o ON o.id = s.organization_id
        WHERE s.organization_id = $1
        "#,
    )
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?;

    if let Some(sub) = existing {
        return Ok(sub);
    }

    // Provision default Starter subscription for existing org
    sqlx::query(
        r#"
        INSERT INTO organization_subscriptions (
            organization_id, plan_id, agreed_monthly_cents, agreed_yearly_cents,
            effective_pooled_storage_bytes, effective_per_mailbox_storage_bytes
        )
        SELECT $1, id, monthly_price_cents, yearly_price_cents, pooled_storage_bytes, per_mailbox_storage_bytes
        FROM subscription_plans
        WHERE is_active = TRUE
        ORDER BY monthly_price_cents ASC
        LIMIT 1
        ON CONFLICT (organization_id) DO NOTHING
        "#,
    )
    .bind(organization_id)
    .execute(pool)
    .await
    .map_err(AppError::internal)?;

    sqlx::query_as::<_, OrgSubscriptionSummary>(
        r#"
        SELECT
            s.organization_id,
            s.plan_id,
            p.code AS plan_code,
            p.name AS plan_name,
            s.billing_cycle,
            s.status,
            s.agreed_monthly_cents,
            s.agreed_yearly_cents,
            s.effective_pooled_storage_bytes,
            s.effective_per_mailbox_storage_bytes,
            o.pooled_storage_used_bytes,
            p.max_mailboxes,
            p.max_aliases_per_mailbox,
            p.max_distribution_groups,
            p.max_employees,
            p.migration_enabled,
            p.support_tier,
            p.version AS plan_version,
            s.current_period_end
        FROM organization_subscriptions s
        JOIN subscription_plans p ON p.id = s.plan_id
        JOIN organizations o ON o.id = s.organization_id
        WHERE s.organization_id = $1
        "#,
    )
    .bind(organization_id)
    .fetch_optional(pool)
    .await
    .map_err(AppError::internal)?
    .ok_or(AppError::NotFound)
}
