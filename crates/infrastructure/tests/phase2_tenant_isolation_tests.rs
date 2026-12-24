use simca_domain::tenant::AuthUser;
use simca_infrastructure::{
    repositories::{auth_repo, domain_repo, org_repo, plan_repo, provisioning_repo},
    security::hash_password,
};
use sqlx::postgres::PgPoolOptions;
use uuid::Uuid;

async fn test_pool() -> sqlx::PgPool {
    let raw = std::env::var("DATABASE_URL")
        .ok()
        .or_else(|| {
            std::fs::read_to_string("../../.env").ok().and_then(|c| {
                c.lines()
                    .find_map(|l| l.strip_prefix("DATABASE_URL="))
                    .map(|v| v.trim().trim_matches('"').to_string())
            })
        })
        .unwrap_or_else(|| {
            "postgres://simca:simca_dev_password@localhost:5432/simca_mail".to_string()
        });
    let url = raw
        .replace("&channel_binding=require", "")
        .replace("?channel_binding=require&", "?")
        .replace("?channel_binding=require", "");
    PgPoolOptions::new()
        .max_connections(5)
        .connect(&url)
        .await
        .expect("connect to PostgreSQL")
}

#[tokio::test]
async fn phase2_cross_tenant_isolation_domain_gate_and_onboarding_persistence() {
    let pool = test_pool().await;
    let suffix = Uuid::new_v4().simple().to_string();
    let pw_hash = hash_password("Phase2Strong!123".to_string()).await.unwrap();

    // Create two independent users (Org A Owner, Org B Owner)
    let (user_a,): (Uuid,) = sqlx::query_as(
        "INSERT INTO users (email, password_hash, full_name, status) VALUES ($1, $2, 'Owner A', 'active') RETURNING id",
    )
    .bind(format!("owner-a-{suffix}@example.com"))
    .bind(&pw_hash)
    .fetch_one(&pool)
    .await
    .unwrap();

    let (user_b,): (Uuid,) = sqlx::query_as(
        "INSERT INTO users (email, password_hash, full_name, status) VALUES ($1, $2, 'Owner B', 'active') RETURNING id",
    )
    .bind(format!("owner-b-{suffix}@example.com"))
    .bind(&pw_hash)
    .fetch_one(&pool)
    .await
    .unwrap();

    let org_a = org_repo::create_organization_with_owner(
        &pool,
        "Org A",
        &format!("org-a-{suffix}"),
        user_a,
    )
    .await
    .expect("create org A");
    let org_b = org_repo::create_organization_with_owner(
        &pool,
        "Org B",
        &format!("org-b-{suffix}"),
        user_b,
    )
    .await
    .expect("create org B");

    // 1. Cross-tenant TenantContext isolation: User A cannot resolve TenantContext for Org B
    let auth_a = AuthUser {
        user_id: user_a,
        session_id: Uuid::new_v4(),
        email: format!("owner-a-{suffix}@example.com"),
        full_name: "Owner A".to_string(),
        is_super_admin: false,
        csrf_token: "csrf".to_string(),
    };
    let cross_ctx = auth_repo::resolve_tenant_context(&pool, &auth_a, org_b.id).await;
    assert!(
        cross_ctx.is_err(),
        "User A must not have TenantContext in Org B"
    );

    let valid_ctx = auth_repo::resolve_tenant_context(&pool, &auth_a, org_a.id)
        .await
        .expect("User A is owner of Org A");
    assert_eq!(valid_ctx.organization_id, org_a.id);

    // 2. Custom domain creation + Simca subdomain rejection + Mailbox gate before TXT verification
    let bad_sub = domain_repo::add_custom_domain(&pool, org_a.id, "acme.simcamail.com", true).await;
    assert!(
        bad_sub.is_err(),
        "temporary Simca subdomains must be rejected"
    );

    let domain_a =
        domain_repo::add_custom_domain(&pool, org_a.id, &format!("orga-{suffix}.com"), true)
            .await
            .expect("add custom domain for Org A");
    assert!(domain_a.domain.ownership_verified_at.is_none());
    assert!(!domain_a.domain.mail_enabled);

    // Org B cannot see Org A's domain
    let org_b_domains = domain_repo::list_org_domains(&pool, org_b.id)
        .await
        .unwrap();
    assert!(org_b_domains.is_empty());

    // Mailbox provisioning must be blocked before domain ownership verification
    let (membership_a,): (Uuid,) = sqlx::query_as(
        "SELECT id FROM organization_memberships WHERE organization_id = $1 AND user_id = $2",
    )
    .bind(org_a.id)
    .bind(user_a)
    .fetch_one(&pool)
    .await
    .unwrap();

    let blocked_mb = provisioning_repo::provision_mailbox(
        &pool,
        org_a.id,
        domain_a.domain.id,
        Some(membership_a),
        "personal",
        "owner",
        "Owner A",
    )
    .await;
    assert!(
        blocked_mb.is_err(),
        "mailbox creation must fail before domain ownership verification"
    );

    // Org A cannot provision a mailbox on Org B's domain (cross-tenant IDOR check)
    let domain_b =
        domain_repo::add_custom_domain(&pool, org_b.id, &format!("orgb-{suffix}.com"), true)
            .await
            .unwrap();
    let idor_mb = provisioning_repo::provision_mailbox(
        &pool,
        org_a.id,
        domain_b.domain.id,
        Some(membership_a),
        "personal",
        "owner",
        "Owner A",
    )
    .await;
    assert!(
        idor_mb.is_err(),
        "Org A must not provision a mailbox on Org B's domain"
    );

    // 3. 7-step onboarding state persistence in PostgreSQL
    let onboarding = domain_repo::get_or_init_onboarding(&pool, org_a.id)
        .await
        .expect("init onboarding");
    assert_eq!(onboarding.current_state, "DOMAIN_ADDED");
    let steps = onboarding
        .step_statuses
        .as_object()
        .expect("step_statuses JSON object");
    for key in [
        "HOSTING",
        "SETUP_USERS",
        "SETUP_GROUPS",
        "DNS_MAPPING",
        "EMAIL_MIGRATION",
        "EMAIL_ACCESS",
        "YOU_ARE_ALL_SET",
    ] {
        assert!(steps.contains_key(key), "missing onboarding step {key}");
    }

    // 4. Dynamic subscription & pooled storage sync
    let sub_a = plan_repo::get_or_provision_org_subscription(&pool, org_a.id)
        .await
        .expect("provision org subscription");
    assert_eq!(sub_a.organization_id, org_a.id);
    assert!(sub_a.effective_pooled_storage_bytes > 0);

    // Cleanup test organizations and users
    sqlx::query("DELETE FROM organizations WHERE id IN ($1, $2)")
        .bind(org_a.id)
        .bind(org_b.id)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM users WHERE id IN ($1, $2)")
        .bind(user_a)
        .bind(user_b)
        .execute(&pool)
        .await
        .unwrap();
}
