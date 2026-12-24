use chrono::{Duration, Utc};
use simca_infrastructure::{
    repositories::{auth_repo, plan_repo},
    security::{generate_opaque_token, hash_password, hash_token, verify_password},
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
async fn phase1_auth_session_rotation_and_password_reset_integration() {
    let pool = test_pool().await;
    let unique = Uuid::new_v4();
    let email = format!("phase1-test-{unique}@example.com");
    let initial_pw = "Phase1StrongPass!99";
    let pw_hash = hash_password(initial_pw.to_string()).await.expect("hash");

    // Insert active user
    let user_id: (Uuid,) = sqlx::query_as(
        r#"
        INSERT INTO users (email, password_hash, full_name, status)
        VALUES ($1, $2, 'Phase1 Test User', 'active')
        RETURNING id
        "#,
    )
    .bind(&email)
    .bind(&pw_hash)
    .fetch_one(&pool)
    .await
    .expect("insert test user");
    let user_id = user_id.0;

    // 1. Valid user lookup & password verification
    let found = auth_repo::find_user_by_email(&pool, &email)
        .await
        .expect("find user")
        .expect("user exists");
    assert_eq!(found.id, user_id);
    assert!(
        verify_password(initial_pw.to_string(), found.password_hash.clone())
            .await
            .unwrap()
    );
    assert!(
        !verify_password("WrongPassword!".to_string(), found.password_hash)
            .await
            .unwrap()
    );

    // 2. Unknown email
    let missing = auth_repo::find_user_by_email(&pool, "nobody-missing-9999@example.com")
        .await
        .expect("query missing");
    assert!(missing.is_none());

    // 3. Create session & resolve
    let token1 = generate_opaque_token();
    let refresh1 = generate_opaque_token();
    let csrf = generate_opaque_token();
    let session_id = auth_repo::create_session(
        &pool,
        user_id,
        None,
        &hash_token(&token1),
        &hash_token(&refresh1),
        &csrf,
        false,
        Utc::now() + Duration::hours(12),
        Utc::now() + Duration::days(30),
        Some("127.0.0.1"),
        Some("phase1-test"),
    )
    .await
    .expect("create session");

    let resolved = auth_repo::resolve_session_user(&pool, &hash_token(&token1))
        .await
        .expect("resolve session")
        .expect("active session");
    assert_eq!(resolved.0.user_id, user_id);
    assert_eq!(resolved.0.session_id, session_id);

    // 4. Refresh token rotation & old refresh rejection
    let token2 = generate_opaque_token();
    let refresh2 = generate_opaque_token();
    let rotated = auth_repo::rotate_session_tokens(
        &pool,
        &hash_token(&refresh1),
        &hash_token(&token2),
        &hash_token(&refresh2),
        Utc::now() + Duration::hours(12),
        Utc::now() + Duration::days(30),
    )
    .await
    .expect("rotate tokens")
    .expect("rotation succeeded");
    assert_eq!(rotated.0, user_id);

    // Old refresh token must no longer work
    let old_refresh = auth_repo::rotate_session_tokens(
        &pool,
        &hash_token(&refresh1),
        &hash_token(&generate_opaque_token()),
        &hash_token(&generate_opaque_token()),
        Utc::now() + Duration::hours(12),
        Utc::now() + Duration::days(30),
    )
    .await
    .expect("reuse check");
    assert!(old_refresh.is_none());

    // Old access token must no longer resolve; new access token must resolve
    assert!(auth_repo::resolve_session_user(&pool, &hash_token(&token1))
        .await
        .unwrap()
        .is_none());
    assert!(auth_repo::resolve_session_user(&pool, &hash_token(&token2))
        .await
        .unwrap()
        .is_some());

    // 5. Password reset revokes all active sessions
    let reset_raw = generate_opaque_token();
    auth_repo::create_password_reset_token(
        &pool,
        user_id,
        &hash_token(&reset_raw),
        Utc::now() + Duration::hours(1),
    )
    .await
    .expect("create reset token");

    let new_pw = "NewPhase1Pass!88";
    let new_hash = hash_password(new_pw.to_string())
        .await
        .expect("hash new pw");
    let reset_uid = auth_repo::confirm_password_reset(&pool, &hash_token(&reset_raw), &new_hash)
        .await
        .expect("confirm reset");
    assert_eq!(reset_uid, user_id);

    // Session must be revoked after password reset
    assert!(auth_repo::resolve_session_user(&pool, &hash_token(&token2))
        .await
        .unwrap()
        .is_none());

    // Password reset token is single-use
    assert!(
        auth_repo::confirm_password_reset(&pool, &hash_token(&reset_raw), &new_hash)
            .await
            .is_err()
    );

    // 6. Inactive account cannot rotate tokens or resolve session
    sqlx::query("UPDATE users SET status = 'suspended' WHERE id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .unwrap();
    let token3 = generate_opaque_token();
    let refresh3 = generate_opaque_token();
    auth_repo::create_session(
        &pool,
        user_id,
        None,
        &hash_token(&token3),
        &hash_token(&refresh3),
        &csrf,
        false,
        Utc::now() + Duration::hours(12),
        Utc::now() + Duration::days(30),
        None,
        None,
    )
    .await
    .unwrap();
    assert!(auth_repo::resolve_session_user(&pool, &hash_token(&token3))
        .await
        .unwrap()
        .is_none());

    // Cleanup test user (cascades sessions & password_resets)
    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(user_id)
        .execute(&pool)
        .await
        .unwrap();
}

#[tokio::test]
async fn phase1_public_plans_returns_active_postgresql_plans() {
    let pool = test_pool().await;
    let plans = plan_repo::list_public_plans(&pool)
        .await
        .expect("list_public_plans from PostgreSQL");
    assert!(
        !plans.is_empty(),
        "expected seeded public subscription plans"
    );
    assert!(plans.iter().all(|p| p.is_active && p.is_public));
}
