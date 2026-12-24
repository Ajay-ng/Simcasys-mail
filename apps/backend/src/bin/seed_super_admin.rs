use simca_infrastructure::security::hash_password;
use sqlx::postgres::PgPoolOptions;
use std::env;

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    let raw_url = env::var("DIRECT_URL")
        .ok()
        .filter(|v| !v.trim().is_empty())
        .or_else(|| env::var("DATABASE_URL").ok())
        .unwrap_or_else(|| {
            "postgres://simca:simca_dev_password@localhost:5432/simca_mail".to_string()
        });
    let database_url = raw_url
        .replace("&channel_binding=require", "")
        .replace("?channel_binding=require&", "?")
        .replace("?channel_binding=require", "");
    let email =
        env::var("SEED_ADMIN_EMAIL").unwrap_or_else(|_| "superadmin@simcamail.local".to_string());
    let password =
        env::var("SEED_ADMIN_PASSWORD").unwrap_or_else(|_| "SimcaAdmin!2026".to_string());
    let full_name =
        env::var("SEED_ADMIN_NAME").unwrap_or_else(|_| "Simca Platform Owner".to_string());

    let probe_pool = PgPoolOptions::new()
        .max_connections(1)
        .connect(&database_url)
        .await
        .expect("failed to connect to PostgreSQL");

    let has_simca_schema: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'simca_mail' AND table_name = 'users')",
    )
    .fetch_one(&probe_pool)
    .await
    .unwrap_or(false);
    probe_pool.close().await;

    let pool = PgPoolOptions::new()
        .max_connections(2)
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
        .connect(&database_url)
        .await
        .expect("failed to connect to PostgreSQL");

    let password_hash = hash_password(password.clone())
        .await
        .expect("failed to hash password");

    sqlx::query(
        r#"
        INSERT INTO users (email, password_hash, full_name, is_super_admin, status)
        VALUES ($1, $2, $3, TRUE, 'active')
        ON CONFLICT ((LOWER(email))) WHERE deleted_at IS NULL
        DO UPDATE SET
            password_hash = EXCLUDED.password_hash,
            is_super_admin = TRUE,
            status = 'active',
            updated_at = now()
        "#,
    )
    .bind(&email)
    .bind(&password_hash)
    .bind(&full_name)
    .execute(&pool)
    .await
    .expect("failed to seed super admin user");

    println!("Seeded local Super Admin user: {email}");
}
