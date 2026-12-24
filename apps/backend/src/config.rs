use std::env;

#[derive(Debug, Clone)]
pub struct AppConfig {
    pub bind_addr: String,
    pub database_url: String,
    pub direct_url: String,
    pub redis_url: String,
    pub cors_allowed_origin: String,
    pub cookie_secure: bool,
    pub session_ttl_hours: i64,
    pub refresh_ttl_days: i64,
}

fn sanitize_pg_url(raw: &str) -> String {
    raw.replace("&channel_binding=require", "")
        .replace("?channel_binding=require&", "?")
        .replace("?channel_binding=require", "")
}

impl AppConfig {
    pub fn from_env() -> Result<Self, String> {
        let database_url = sanitize_pg_url(
            &env::var("DATABASE_URL").map_err(|_| "DATABASE_URL must be set".to_string())?,
        );
        let direct_url = env::var("DIRECT_URL")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .map(|v| sanitize_pg_url(&v))
            .unwrap_or_else(|| database_url.clone());

        Ok(Self {
            bind_addr: env::var("API_BIND_ADDR").unwrap_or_else(|_| "0.0.0.0:8081".to_string()),
            database_url,
            direct_url,
            redis_url: env::var("REDIS_URL")
                .unwrap_or_else(|_| "redis://localhost:6379".to_string()),
            cors_allowed_origin: env::var("CORS_ALLOWED_ORIGIN")
                .unwrap_or_else(|_| "http://localhost:3000".to_string()),
            cookie_secure: env::var("COOKIE_SECURE")
                .map(|v| v == "true")
                .unwrap_or(false),
            session_ttl_hours: env::var("SESSION_TTL_HOURS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(24),
            refresh_ttl_days: env::var("REFRESH_TTL_DAYS")
                .ok()
                .and_then(|v| v.parse().ok())
                .unwrap_or(14),
        })
    }
}
