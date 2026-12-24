use sqlx::PgPool;
use std::sync::Arc;
use tokio::sync::broadcast;

use crate::config::AppConfig;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub redis: redis::aio::ConnectionManager,
    pub config: Arc<AppConfig>,
    pub plan_updates_tx: broadcast::Sender<i64>,
}
