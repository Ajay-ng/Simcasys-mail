use simca_infrastructure::{
    dns::{evaluate_txt_records, parse_dig_txt_line, run_dig_with_timeout},
    security::hash_token,
};
use sqlx::postgres::PgPoolOptions;
use std::time::{Duration, Instant};

fn read_env_var(key: &str) -> Option<String> {
    std::env::var(key).ok().or_else(|| {
        std::fs::read_to_string("../../.env").ok().and_then(|c| {
            c.lines()
                .find_map(|l| l.strip_prefix(&format!("{key}=")))
                .map(|v| v.trim().trim_matches('"').to_string())
        })
    })
}

fn sanitize_pg_url(raw: &str) -> String {
    raw.replace("&channel_binding=require", "")
        .replace("?channel_binding=require&", "?")
        .replace("?channel_binding=require", "")
}

const EXPECTED_FULL_TOKEN: &str =
    "simca-verify=7f70987bf5f39128e3ba692130026926d34c56f54c99064725ec9a75b9ca4caa";

#[test]
fn exact_dns_token_matching_passes() {
    let res = evaluate_txt_records(
        "_simca-verify.www.simcasys.com",
        vec![EXPECTED_FULL_TOKEN.to_string()],
        EXPECTED_FULL_TOKEN,
    );
    assert!(res.matched);
    assert_eq!(res.status, "verified");
}

#[test]
fn old_shortened_token_does_not_match() {
    let res = evaluate_txt_records(
        "_simca-verify.www.simcasys.com",
        vec!["simca-verify=70910...1e8930".to_string()],
        EXPECTED_FULL_TOKEN,
    );
    assert!(!res.matched);
    assert_eq!(res.status, "incorrect");
}

#[test]
fn mismatched_dns_token_is_rejected() {
    let res = evaluate_txt_records(
        "_simca-verify.www.simcasys.com",
        vec![
            "simca-verify=0000000000000000000000000000000000000000000000000000000000000000"
                .to_string(),
        ],
        EXPECTED_FULL_TOKEN,
    );
    assert!(!res.matched);
    assert_eq!(res.status, "incorrect");
}

#[test]
fn multiple_txt_records_matches_expected_token() {
    let res = evaluate_txt_records(
        "_simca-verify.www.simcasys.com",
        vec![
            "v=spf1 include:_spf.example.com ~all".to_string(),
            "simca-verify=70910...1e8930".to_string(),
            EXPECTED_FULL_TOKEN.to_string(),
        ],
        EXPECTED_FULL_TOKEN,
    );
    assert!(res.matched);
    assert_eq!(res.status, "verified");
}

#[test]
fn split_txt_record_values_are_reconstructed() {
    let raw_dig_line =
        "\"simca-verify=7f70987bf5f39128e3ba692130026926\" \"d34c56f54c99064725ec9a75b9ca4caa\"";
    let reconstructed = parse_dig_txt_line(raw_dig_line);
    assert_eq!(reconstructed, EXPECTED_FULL_TOKEN);

    let res = evaluate_txt_records(
        "_simca-verify.www.simcasys.com",
        vec![reconstructed],
        EXPECTED_FULL_TOKEN,
    );
    assert!(res.matched);
    assert_eq!(res.status, "verified");
}

#[test]
fn missing_dns_record_returns_pending_propagation() {
    let res = evaluate_txt_records(
        "_simca-verify.www.simcasys.com",
        Vec::new(),
        EXPECTED_FULL_TOKEN,
    );
    assert!(!res.matched);
    assert_eq!(res.status, "pending_propagation");
}

#[test]
fn display_hint_is_never_used_for_verification() {
    let hint = "simca-verify=7f709...ca4caa";
    assert_ne!(hash_token(hint), hash_token(EXPECTED_FULL_TOKEN));
    let res = evaluate_txt_records(
        "_simca-verify.www.simcasys.com",
        vec![hint.to_string()],
        EXPECTED_FULL_TOKEN,
    );
    assert!(!res.matched);
    assert_eq!(res.status, "incorrect");
}

#[tokio::test]
async fn dns_lookup_timeout_is_handled_cleanly() {
    let res = run_dig_with_timeout(
        "TXT",
        "_simca-verify.www.simcasys.com",
        Duration::from_nanos(1),
    )
    .await;
    assert_eq!(res, Err("dns_timeout"));
}

#[tokio::test]
async fn sqlx_connectivity_and_domain_token_audit() {
    let raw_db = read_env_var("DATABASE_URL").expect("DATABASE_URL in .env");
    let db_url = sanitize_pg_url(&raw_db);

    let t0 = Instant::now();
    let pool = PgPoolOptions::new()
        .min_connections(2)
        .max_connections(15)
        .acquire_timeout(Duration::from_secs(15))
        .idle_timeout(Duration::from_secs(120))
        .max_lifetime(Duration::from_secs(300))
        .test_before_acquire(true)
        .connect(&db_url)
        .await
        .expect("connect to DATABASE_URL");
    let connect_ms = t0.elapsed().as_millis();

    let ping: i32 = sqlx::query_scalar("SELECT 1")
        .fetch_one(&pool)
        .await
        .expect("SELECT 1");
    assert_eq!(ping, 1);

    let mut handles = Vec::new();
    for _ in 0..10 {
        let p = pool.clone();
        handles.push(tokio::spawn(async move {
            let v: i32 = sqlx::query_scalar("SELECT 1").fetch_one(&p).await.unwrap();
            assert_eq!(v, 1);
        }));
    }
    for h in handles {
        h.await.unwrap();
    }

    // Read-only Phase 1 audit for www.simcasys.com (including any soft-deleted rows)
    let simcasys_count: i64 =
        sqlx::query_scalar("SELECT COUNT(*) FROM domains WHERE domain_name = 'www.simcasys.com'")
            .fetch_one(&pool)
            .await
            .expect("count www.simcasys.com");

    let shortened_in_hints: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM domains WHERE txt_token_hint LIKE '%70910%1e8930%'",
    )
    .fetch_one(&pool)
    .await
    .expect("check txt_token_hint");

    let shortened_in_values: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM domains WHERE txt_verification_value LIKE '%70910%1e8930%'",
    )
    .fetch_one(&pool)
    .await
    .expect("check txt_verification_value");

    let shortened_in_dns_details: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM domains WHERE dns_status_details::text LIKE '%70910%1e8930%'",
    )
    .fetch_one(&pool)
    .await
    .expect("check dns_status_details");

    let row: Option<(
        String,
        String,
        String,
        Option<i32>,
        i32,
        Option<chrono::DateTime<chrono::Utc>>,
        i32,
        String,
    )> = sqlx::query_as(
        r#"
        SELECT txt_host, txt_token_hash, txt_token_hint,
               LENGTH(txt_verification_value), LENGTH(txt_token_hash),
               ownership_verified_at, verification_attempts, status
        FROM domains
        WHERE domain_name = 'www.simcasys.com' AND deleted_at IS NULL
        "#,
    )
    .fetch_optional(&pool)
    .await
    .expect("query www.simcasys.com");

    if let Some((
        txt_host,
        txt_token_hash,
        txt_token_hint,
        val_len,
        hash_len,
        ownership_verified_at,
        verification_attempts,
        status,
    )) = row
    {
        assert_eq!(txt_host, "_simca-verify.www.simcasys.com");
        assert_eq!(txt_token_hash, hash_token(EXPECTED_FULL_TOKEN));
        assert_eq!(val_len, Some(77));
        println!(
            "PHASE1_AUDIT: connect_ms={connect_ms} simcasys_count={simcasys_count} shortened_in_hints={shortened_in_hints} shortened_in_values={shortened_in_values} shortened_in_dns_details={shortened_in_dns_details} txt_host={txt_host} txt_token_hint={txt_token_hint} val_len={val_len:?} hash_len={hash_len} ownership_verified_at={ownership_verified_at:?} verification_attempts={verification_attempts} status={status}"
        );
    }

    pool.close().await;
}
