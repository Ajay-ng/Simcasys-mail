use simca_infrastructure::{repositories::mail_repo, smtp::SmtpConfig};
use sqlx::postgres::PgPoolOptions;
use std::{env, time::Duration};
use tokio::signal::unix::{signal, SignalKind};
use tracing::{error, info, warn};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

fn sanitize_pg_url(raw: &str) -> String {
    raw.replace("&channel_binding=require", "")
        .replace("?channel_binding=require&", "?")
        .replace("?channel_binding=require", "")
}

async fn wait_for_shutdown_signal() {
    let ctrl_c = async {
        let _ = tokio::signal::ctrl_c().await;
    };

    #[cfg(unix)]
    let terminate = async {
        match signal(SignalKind::terminate()) {
            Ok(mut sigterm) => {
                sigterm.recv().await;
            }
            Err(_) => std::future::pending::<()>().await,
        }
    };

    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        _ = ctrl_c => {
            info!("simca-worker received SIGINT; draining current batch");
        }
        _ = terminate => {
            info!("simca-worker received SIGTERM; draining current batch");
        }
    }
}

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    tracing_subscriber::registry()
        .with(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .with(tracing_subscriber::fmt::layer().json())
        .init();

    let smtp_cfg = match SmtpConfig::from_env_validated() {
        Ok(cfg) => cfg,
        Err(err) => {
            error!(error = %err, "simca-worker invalid SMTP configuration");
            std::process::exit(1);
        }
    };

    let database_url = sanitize_pg_url(
        &env::var("DATABASE_URL")
            .or_else(|_| env::var("DIRECT_URL"))
            .expect("DATABASE_URL or DIRECT_URL must be set"),
    );
    let direct_url = env::var("DIRECT_URL")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .map(|v| sanitize_pg_url(&v))
        .unwrap_or_else(|| database_url.clone());

    let probe_pool = PgPoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(10))
        .connect(&direct_url)
        .await
        .expect("simca-worker failed to connect to PostgreSQL");

    let has_simca_schema: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'simca_mail' AND table_name = 'users')",
    )
    .fetch_one(&probe_pool)
    .await
    .unwrap_or(false);
    probe_pool.close().await;

    let pool_url = if has_simca_schema {
        info!("simca-worker using isolated PostgreSQL schema `simca_mail`");
        &direct_url
    } else {
        &database_url
    };

    let pool = PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(10))
        .idle_timeout(Duration::from_secs(60))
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
        .expect("simca-worker failed to connect to PostgreSQL pool");

    sqlx::query("SELECT 1")
        .execute(&pool)
        .await
        .expect("simca-worker PostgreSQL readiness check failed");

    let poll_interval_secs = env::var("WORKER_POLL_INTERVAL_SECS")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .filter(|&v| v > 0)
        .unwrap_or(5);

    let mut listener = sqlx::postgres::PgListener::connect_with(&pool)
        .await
        .ok();
    if let Some(ref mut l) = listener {
        if let Err(err) = l.listen("simca_mail_outbox").await {
            warn!(error = ?err, "failed to LISTEN on simca_mail_outbox; falling back to polling");
            listener = None;
        }
    }

    info!(
        poll_interval_secs,
        smtp_configured = smtp_cfg.is_some(),
        instant_notify = listener.is_some(),
        "simca-worker initialized and ready"
    );

    let shutdown = wait_for_shutdown_signal();
    tokio::pin!(shutdown);

    loop {
        match mail_repo::process_retry_queue(&pool, smtp_cfg.as_ref()).await {
            Ok(count) if count > 0 => {
                info!(
                    processed = count,
                    "processed queued/retryable outgoing messages"
                );
            }
            Ok(_) => {}
            Err(err) => {
                warn!(error = ?err, "mail retry queue iteration failed");
            }
        }

        if let Some(ref mut l) = listener {
            tokio::select! {
                _ = &mut shutdown => {
                    break;
                }
                _ = l.recv() => {}
                _ = tokio::time::sleep(Duration::from_secs(poll_interval_secs)) => {}
            }
        } else {
            tokio::select! {
                _ = &mut shutdown => {
                    break;
                }
                _ = tokio::time::sleep(Duration::from_secs(poll_interval_secs)) => {}
            }
        }
    }

    pool.close().await;
    info!("simca-worker exited cleanly");
}
