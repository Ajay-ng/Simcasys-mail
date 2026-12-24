use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use simca_domain::{
    error::{ErrorBody, ErrorEnvelope},
    AppError,
};
use tracing::error;
use uuid::Uuid;

pub struct ApiError(pub AppError);

impl From<AppError> for ApiError {
    fn from(value: AppError) -> Self {
        Self(value)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let request_id = format!("req_{}", Uuid::new_v4());
        let status = match &self.0 {
            AppError::Validation(_) => StatusCode::UNPROCESSABLE_ENTITY,
            AppError::Unauthorized => StatusCode::UNAUTHORIZED,
            AppError::Forbidden => StatusCode::FORBIDDEN,
            AppError::NotFound => StatusCode::NOT_FOUND,
            AppError::Conflict(_) => StatusCode::CONFLICT,
            AppError::QuotaExceeded(_) => StatusCode::PAYMENT_REQUIRED,
            AppError::RateLimited => StatusCode::TOO_MANY_REQUESTS,
            AppError::Internal(err) => {
                error!(request_id = %request_id, error = %err, "internal server error");
                StatusCode::INTERNAL_SERVER_ERROR
            }
        };

        let public_message = match &self.0 {
            AppError::Validation(msg) => msg.clone(),
            AppError::Unauthorized => "Please sign in to continue.".to_string(),
            AppError::Forbidden => "You don't have permission to perform this action.".to_string(),
            AppError::NotFound => "We couldn't find what you were looking for.".to_string(),
            AppError::Conflict(msg) => msg.clone(),
            AppError::QuotaExceeded(msg) => msg.clone(),
            AppError::RateLimited => {
                "Too many attempts. Please wait a moment and try again.".to_string()
            }
            AppError::Internal(_) => {
                "Something went wrong on our end. Please try again in a moment.".to_string()
            }
        };

        let body = ErrorEnvelope {
            error: ErrorBody {
                code: self.0.code(),
                message: public_message,
                details: vec![],
                request_id,
            },
        };

        (status, Json(body)).into_response()
    }
}
