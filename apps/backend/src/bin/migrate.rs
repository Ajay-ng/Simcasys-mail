use sqlx::postgres::PgPoolOptions;
use std::{env, time::Duration};

#[tokio::main]
async fn main() {
    dotenvy::dotenv().ok();

    let raw_url = env::var("DATABASE_URL")
        .or_else(|_| env::var("DIRECT_URL"))
        .expect("DATABASE_URL or DIRECT_URL must be set");
    let database_url = raw_url
        .replace("&channel_binding=require", "")
        .replace("?channel_binding=require&", "?")
        .replace("?channel_binding=require", "");

    let pool = PgPoolOptions::new()
        .max_connections(2)
        .acquire_timeout(Duration::from_secs(15))
        .connect(&database_url)
        .await
        .expect("failed to connect to PostgreSQL");

    println!("Running SQLx migrations from database/migrations...");
    sqlx::migrate!("../../database/migrations")
        .run(&pool)
        .await
        .expect("SQLx migration failed");

    println!("SQLx migrations applied successfully.");
}
