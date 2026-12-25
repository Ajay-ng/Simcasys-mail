mod config;
mod error;
mod extractors;
mod routes;
mod state;

use axum::{
    http::{header, Method, StatusCode},
    routing::{get, patch, post},
    Router,
};
use sqlx::postgres::PgPoolOptions;
use std::{sync::Arc, time::Duration};
use tokio::sync::broadcast;
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    limit::RequestBodyLimitLayer,
    request_id::{MakeRequestUuid, PropagateRequestIdLayer, SetRequestIdLayer},
    timeout::TimeoutLayer,
    trace::TraceLayer,
};
use tracing::info;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::{config::AppConfig, state::AppState};

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .with(tracing_subscriber::fmt::layer().json())
        .init();

    let config = Arc::new(AppConfig::from_env().expect("invalid configuration"));
    if let Err(err) = simca_infrastructure::smtp::SmtpConfig::from_env_validated() {
        panic!("invalid SMTP configuration: {err}");
    }

    // Probe direct_url (or database_url) once at startup to detect whether the isolated
    // `simca_mail` schema exists (e.g. shared Neon DB where `public` holds another app).
    let probe_pool = PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(10))
        .connect(&config.direct_url)
        .await
        .expect("failed to connect to PostgreSQL (DIRECT_URL / DATABASE_URL)");

    let has_simca_schema: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'simca_mail' AND table_name = 'users')",
    )
    .fetch_one(&probe_pool)
    .await
    .unwrap_or(false);
    probe_pool.close().await;

    let pool_url = if has_simca_schema {
        info!("using isolated PostgreSQL schema `simca_mail` via DIRECT_URL");
        &config.direct_url
    } else {
        &config.database_url
    };

    let connect_started = std::time::Instant::now();
    let db = PgPoolOptions::new()
        .min_connections(2)
        .max_connections(15)
        .acquire_timeout(Duration::from_secs(15))
        .idle_timeout(Duration::from_secs(120))
        .max_lifetime(Duration::from_secs(300))
        .test_before_acquire(false)
        .after_connect(move |conn, _meta| {
            Box::pin(async move {
                if has_simca_schema {
                    sqlx::query("SET search_path TO simca_mail, public")
                        .execute(conn)
                        .await?;
                }
                Ok(())
            })
        })
        .connect(pool_url)
        .await
        .expect("failed to connect to PostgreSQL");
    let pool_connect_ms = connect_started.elapsed().as_millis();

    let ping_started = std::time::Instant::now();
    let _: i32 = sqlx::query_scalar("SELECT 1")
        .fetch_one(&db)
        .await
        .expect("failed initial PostgreSQL health ping");
    let initial_ping_ms = ping_started.elapsed().as_millis();

    info!(
        schema_mode = if has_simca_schema { "simca_mail" } else { "public" },
        min_connections = 2_u32,
        max_connections = 15_u32,
        acquire_timeout_secs = 15_u64,
        idle_timeout_secs = 120_u64,
        max_lifetime_secs = 300_u64,
        pool_connect_ms = %pool_connect_ms,
        initial_ping_ms = %initial_ping_ms,
        "PostgreSQL SQLx pool initialized"
    );

    let redis_client = redis::Client::open(config.redis_url.as_str()).expect("invalid REDIS_URL");
    let redis = match tokio::time::timeout(
        Duration::from_secs(2),
        redis::aio::ConnectionManager::new(redis_client.clone()),
    )
    .await
    {
        Ok(Ok(conn)) => conn,
        _ => {
            if let Ok(home) = std::env::var("HOME") {
                let local_redis = format!("{home}/.local/bin/redis-server");
                let _ = std::process::Command::new(&local_redis)
                    .args(["--port", "6379", "--dir", "/tmp", "--daemonize", "yes"])
                    .status()
                    .or_else(|_| {
                        std::process::Command::new("redis-server")
                            .args(["--port", "6379", "--dir", "/tmp", "--daemonize", "yes"])
                            .status()
                    });
                tokio::time::sleep(Duration::from_millis(300)).await;
            }
            redis::aio::ConnectionManager::new(redis_client)
                .await
                .expect("failed to connect to Redis")
        }
    };

    let (plan_updates_tx, _) = broadcast::channel::<i64>(64);

    let state = AppState {
        db,
        redis,
        config: Arc::clone(&config),
        plan_updates_tx,
    };

    let configured_origins: Vec<String> = config
        .cors_allowed_origin
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let allow_dev_localhost = !config.cookie_secure;

    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::predicate(move |origin, _req| {
            let Ok(s) = origin.to_str() else {
                return false;
            };
            if configured_origins.iter().any(|allowed| allowed == s) {
                return true;
            }
            allow_dev_localhost
                && (s.starts_with("http://localhost:") || s.starts_with("http://127.0.0.1:"))
        }))
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::PUT,
            Method::DELETE,
        ])
        .allow_headers([
            header::CONTENT_TYPE,
            header::HeaderName::from_static("x-csrf-token"),
        ])
        .allow_credentials(true);

    let api_v1 = Router::new()
        .route("/public/plans", get(routes::public::list_public_plans))
        .route("/public/plans/events", get(routes::public::plan_events_sse))
        .route(
            "/auth/register-organization",
            post(routes::auth::register_organization),
        )
        .route("/auth/login", post(routes::auth::login))
        .route("/auth/logout", post(routes::auth::logout))
        .route("/auth/refresh", post(routes::auth::refresh_session))
        .route("/auth/me", get(routes::auth::me))
        .route("/me", get(routes::profile::get_profile))
        .route("/me/profile", patch(routes::profile::update_profile))
        .route(
            "/me/profile/photo",
            get(routes::profile::get_profile_photo)
                .post(routes::profile::upload_profile_photo)
                .delete(routes::profile::delete_profile_photo),
        )
        .route(
            "/me/preferences",
            get(routes::profile::get_preferences).patch(routes::profile::update_preferences),
        )
        .route(
            "/me/email-settings",
            get(routes::profile::get_email_settings).patch(routes::profile::update_email_settings),
        )
        .route(
            "/me/email-settings/signatures",
            post(routes::profile::create_own_signature),
        )
        .route(
            "/me/email-settings/signatures/{signature_id}",
            axum::routing::delete(routes::profile::delete_own_signature),
        )
        .route(
            "/me/password/change",
            post(routes::profile::change_password),
        )
        .route("/me/security", get(routes::profile::get_security))
        .route("/me/mfa/toggle", post(routes::profile::toggle_mfa))
        .route("/me/sessions", get(routes::profile::list_sessions))
        .route(
            "/me/sessions/revoke-others",
            post(routes::profile::revoke_other_sessions),
        )
        .route(
            "/me/sessions/{session_id}",
            axum::routing::delete(routes::profile::revoke_session),
        )
        .route("/auth/activate", post(routes::auth::activate_employee))
        .route(
            "/auth/password-reset/request",
            post(routes::auth::request_password_reset),
        )
        .route(
            "/auth/password-reset/confirm",
            post(routes::auth::confirm_password_reset),
        )
        .route(
            "/auth/switch-organization",
            post(routes::auth::switch_organization),
        )
        .route("/organization-admin/profile", get(routes::org::get_profile))
        .route(
            "/organization-admin/subscription",
            get(routes::org::get_subscription),
        )
        .route(
            "/organization-admin/onboarding",
            get(routes::org::get_onboarding),
        )
        .route(
            "/organization-admin/onboarding/skip",
            post(routes::org::skip_onboarding_step),
        )
        .route(
            "/organization-admin/onboarding/complete",
            post(routes::org::complete_onboarding_flow),
        )
        .route(
            "/organization-admin/email-access",
            get(routes::org::get_email_access_settings),
        )
        .route(
            "/organization-admin/migrations",
            get(routes::org::list_migrations).post(routes::org::create_migration),
        )
        .route(
            "/organization-admin/domains",
            get(routes::org::list_domains).post(routes::org::add_domain),
        )
        .route(
            "/organization-admin/domains/{domain_id}/verify-txt",
            post(routes::org::verify_domain_txt),
        )
        .route(
            "/organization-admin/domains/{domain_id}/check-dns",
            post(routes::org::check_domain_dns),
        )
        .route(
            "/organization-admin/employees",
            post(routes::org::create_employee),
        )
        .route(
            "/organization-admin/employees/bulk-csv",
            post(routes::org::bulk_csv_employees),
        )
        .route(
            "/organization-admin/mailboxes",
            get(routes::org::list_mailboxes).post(routes::org::provision_mailbox),
        )
        .route(
            "/organization-admin/mailboxes/{mailbox_id}/app-passwords",
            post(routes::org::create_app_password),
        )
        .route(
            "/organization-admin/aliases",
            get(routes::org::list_aliases).post(routes::org::create_alias),
        )
        .route(
            "/organization-admin/groups",
            get(routes::org::list_groups).post(routes::org::create_group),
        )
        .route(
            "/organization-admin/groups/{group_id}",
            patch(routes::org::update_group).delete(routes::org::delete_group),
        )
        .route(
            "/organization-admin/groups/{group_id}/members",
            get(routes::org::list_group_members).post(routes::org::add_group_member),
        )
        .route(
            "/organization-admin/groups/{group_id}/members/{membership_id}",
            axum::routing::delete(routes::org::remove_group_member),
        )
        .route(
            "/organization-admin/members",
            get(routes::org::list_members),
        )
        .route(
            "/organization-admin/members/paged",
            get(routes::org::list_members_paged),
        )
        .route(
            "/organization-admin/members/bulk-role",
            post(routes::org::bulk_assign_member_role),
        )
        .route(
            "/organization-admin/members/{membership_id}",
            patch(routes::org::update_member),
        )
        .route(
            "/organization-admin/members/{membership_id}/reset-password",
            post(routes::org::reset_member_password),
        )
        .route(
            "/organization-admin/members/{membership_id}/tfa",
            patch(routes::org::set_member_tfa),
        )
        .route(
            "/organization-admin/mailboxes/{mailbox_id}/signatures",
            get(routes::org::list_mailbox_signatures).post(routes::org::create_mailbox_signature),
        )
        .route(
            "/organization-admin/invitations",
            get(routes::org::list_invitations).post(routes::org::create_invitation),
        )
        .route(
            "/organization-admin/invitations/{invitation_id}/resend",
            post(routes::org::resend_invitation),
        )
        .route(
            "/organization-admin/invitations/{invitation_id}/revoke",
            post(routes::org::revoke_invitation),
        )
        .route(
            "/organization-admin/security/overview",
            get(routes::org::get_security_overview),
        )
        .route(
            "/organization-admin/security/roles",
            get(routes::org::list_security_roles).post(routes::org::create_custom_security_role),
        )
        .route(
            "/organization-admin/security/roles/{role_id}",
            patch(routes::org::update_custom_security_role),
        )
        .route(
            "/organization-admin/security/roles/assign",
            post(routes::org::assign_security_role),
        )
        .route(
            "/organization-admin/security/roles/assignments/{assignment_id}",
            axum::routing::delete(routes::org::remove_security_role_assignment),
        )
        .route(
            "/organization-admin/security/policies",
            get(routes::org::get_security_policies).patch(routes::org::update_security_policies),
        )
        .route(
            "/organization-admin/security/quarantine",
            get(routes::org::list_quarantine),
        )
        .route(
            "/organization-admin/security/quarantine/{id}/release",
            post(routes::org::release_quarantine),
        )
        .route(
            "/organization-admin/security/quarantine/{id}",
            axum::routing::delete(routes::org::delete_quarantine),
        )
        .route(
            "/organization-admin/security/dsr",
            get(routes::org::list_dsr).post(routes::org::create_dsr),
        )
        .route(
            "/organization-admin/audit-logs",
            get(routes::org::list_audit_logs),
        )
        .route(
            "/organization-admin/mail-operations",
            get(routes::org::get_mail_operations),
        )
        .route(
            "/mail/folders",
            get(routes::mail::list_folders).post(routes::mail::create_folder),
        )
        .route(
            "/mail/tags",
            get(routes::mail::list_tags).post(routes::mail::create_tag),
        )
        .route("/mail/messages", get(routes::mail::list_messages))
        .route(
            "/mail/messages/bulk",
            post(routes::mail::bulk_update_messages),
        )
        .route(
            "/mail/messages/{message_id}",
            get(routes::mail::get_message).patch(routes::mail::update_message),
        )
        .route("/mail/drafts", post(routes::mail::save_draft))
        .route("/mail/send", post(routes::mail::send_message))
        .route(
            "/mail/submissions/{idempotency_key}",
            get(routes::mail::get_submission_status),
        )
        .route("/mail/attachments", post(routes::mail::upload_attachment))
        .route(
            "/mail/attachments/{attachment_id}",
            get(routes::mail::download_attachment),
        )
        .route(
            "/internal/mail/inbound",
            post(routes::mail::ingest_inbound_mail),
        )
        .route("/admin/me", get(routes::super_admin::get_admin_me))
        .route("/admin/overview", get(routes::super_admin::get_overview))
        .route(
            "/admin/organizations",
            get(routes::super_admin::list_organizations),
        )
        .route(
            "/admin/organizations/{organization_id}/status",
            patch(routes::super_admin::update_organization_status),
        )
        .route(
            "/admin/plans",
            get(routes::super_admin::list_plans).post(routes::super_admin::create_plan),
        )
        .route(
            "/admin/plans/{plan_id}",
            patch(routes::super_admin::update_plan),
        )
        .route(
            "/admin/roles",
            get(routes::super_admin::list_platform_roles)
                .post(routes::super_admin::create_platform_role),
        )
        .route(
            "/admin/roles/{role_id}",
            patch(routes::super_admin::update_platform_role)
                .delete(routes::super_admin::delete_platform_role),
        )
        .route(
            "/admin/role-assignments",
            get(routes::super_admin::list_role_assignments).post(routes::super_admin::assign_role),
        )
        .route(
            "/admin/role-assignments/{assignment_id}",
            axum::routing::delete(routes::super_admin::revoke_role_assignment),
        )
        .route(
            "/admin/audit-logs",
            get(routes::super_admin::list_audit_logs),
        );

    let app = Router::new()
        .route("/healthz", get(routes::health::healthz))
        .route("/readyz", get(routes::health::readyz))
        .nest("/api/v1", api_v1)
        .layer(RequestBodyLimitLayer::new(2 * 1024 * 1024))
        .layer(TimeoutLayer::with_status_code(
            StatusCode::REQUEST_TIMEOUT,
            Duration::from_secs(45),
        ))
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .layer(PropagateRequestIdLayer::x_request_id())
        .layer(SetRequestIdLayer::x_request_id(MakeRequestUuid))
        .with_state(state);
    let listener = match tokio::net::TcpListener::bind(&config.bind_addr).await {
        Ok(l) => l,
        Err(e) if e.kind() == std::io::ErrorKind::AddrInUse => {
            let mut bound = None;
            for port in 8081..=8099 {
                let candidate = format!("0.0.0.0:{port}");
                if let Ok(l) = tokio::net::TcpListener::bind(&candidate).await {
                    bound = Some(l);
                    break;
                }
            }
            bound.expect("failed to bind API listener on any port 8081..=8099")
        }
        Err(e) => panic!("failed to bind API listener: {e}"),
    };
    let actual_addr = listener.local_addr().expect("listener local_addr");
    info!(addr = %actual_addr, "simca-backend listening");

    axum::serve(listener, app)
        .with_graceful_shutdown(shutdown_signal())
        .await
        .expect("server error");
}

async fn shutdown_signal() {
    let _ = tokio::signal::ctrl_c().await;
    info!("shutdown signal received, draining simca-backend");
}
