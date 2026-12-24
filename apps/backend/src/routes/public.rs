use axum::{
    extract::State,
    response::sse::{Event, KeepAlive, Sse},
    Json,
};
use simca_infrastructure::repositories::plan_repo;
use std::convert::Infallible;
use std::time::Duration;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::StreamExt;

use crate::{error::ApiError, state::AppState};

pub const PUBLIC_PLANS_CACHE_KEY: &str = "simca:v1:plans:public";

pub async fn list_public_plans(
    State(state): State<AppState>,
) -> Result<Json<Vec<plan_repo::SubscriptionPlanRow>>, ApiError> {
    let mut conn = state.redis.clone();
    if let Ok(Some(cached)) = redis::cmd("GET")
        .arg(PUBLIC_PLANS_CACHE_KEY)
        .query_async::<Option<String>>(&mut conn)
        .await
    {
        if let Ok(plans) = serde_json::from_str::<Vec<plan_repo::SubscriptionPlanRow>>(&cached) {
            return Ok(Json(plans));
        }
    }

    let plans = plan_repo::list_public_plans(&state.db).await?;
    if let Ok(serialized) = serde_json::to_string(&plans) {
        let _: Result<(), _> = redis::cmd("SET")
            .arg(PUBLIC_PLANS_CACHE_KEY)
            .arg(serialized)
            .arg("EX")
            .arg(300)
            .query_async(&mut conn)
            .await;
    }

    Ok(Json(plans))
}

pub async fn invalidate_public_plans_cache(state: &AppState, version: i64) {
    let mut conn = state.redis.clone();
    let _: Result<(), _> = redis::cmd("DEL")
        .arg(PUBLIC_PLANS_CACHE_KEY)
        .query_async(&mut conn)
        .await;
    let _ = state.plan_updates_tx.send(version);
}

pub async fn plan_events_sse(
    State(state): State<AppState>,
) -> Sse<impl tokio_stream::Stream<Item = Result<Event, Infallible>>> {
    let rx = state.plan_updates_tx.subscribe();
    let stream = BroadcastStream::new(rx).map(|res| {
        let data = match res {
            Ok(version) => format!("{{\"version\":{version}}}"),
            Err(_) => "{}".to_string(),
        };
        Ok(Event::default().event("plan_updated").data(data))
    });
    Sse::new(stream).keep_alive(
        KeepAlive::new()
            .interval(Duration::from_secs(20))
            .text("keep-alive"),
    )
}
