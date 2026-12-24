use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use rand::RngCore;
use sha2::{Digest, Sha256};
use simca_domain::{AppError, DomainResult};
use totp_rs::{Algorithm, Secret, TOTP};

/// Hash a password with Argon2id on a blocking thread so Tokio workers never stall.
pub async fn hash_password(password: String) -> DomainResult<String> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut OsRng);
        Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .map(|h| h.to_string())
            .map_err(|e| {
                AppError::internal(std::io::Error::new(
                    std::io::ErrorKind::Other,
                    e.to_string(),
                ))
            })
    })
    .await
    .map_err(AppError::internal)?
}

/// Verify a password against an Argon2id hash on a blocking thread.
pub async fn verify_password(password: String, hash: String) -> DomainResult<bool> {
    tokio::task::spawn_blocking(move || {
        let parsed = PasswordHash::new(&hash).map_err(|e| {
            AppError::internal(std::io::Error::new(
                std::io::ErrorKind::Other,
                e.to_string(),
            ))
        })?;
        Ok(Argon2::default()
            .verify_password(password.as_bytes(), &parsed)
            .is_ok())
    })
    .await
    .map_err(AppError::internal)?
}

/// Generate a cryptographically random 32-byte hex token.
pub fn generate_opaque_token() -> String {
    let mut bytes = [0u8; 32];
    OsRng.fill_bytes(&mut bytes);
    hex::encode(bytes)
}

/// SHA-256 hex digest for storing session/activation/reset tokens safely.
pub fn hash_token(raw_token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(raw_token.as_bytes());
    hex::encode(hasher.finalize())
}

/// Verify a 6-digit TOTP code against a base32 secret.
pub fn verify_totp_code(secret_base32: &str, code: &str) -> DomainResult<bool> {
    let secret = Secret::Encoded(secret_base32.to_string())
        .to_bytes()
        .map_err(|e| {
            AppError::internal(std::io::Error::new(
                std::io::ErrorKind::InvalidData,
                e.to_string(),
            ))
        })?;
    let totp = TOTP::new(
        Algorithm::SHA1,
        6,
        1,
        30,
        secret,
        Some("Simca Mail".to_string()),
        "simca-user".to_string(),
    )
    .map_err(|e| {
        AppError::internal(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            e.to_string(),
        ))
    })?;
    Ok(totp.check_current(code).unwrap_or(false))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn argon2id_round_trip() {
        let hash = hash_password("SimcaSecurePass!2026".to_string())
            .await
            .unwrap();
        assert!(
            verify_password("SimcaSecurePass!2026".to_string(), hash.clone())
                .await
                .unwrap()
        );
        assert!(!verify_password("WrongPass".to_string(), hash)
            .await
            .unwrap());
    }

    #[test]
    fn token_hashing_is_deterministic_and_non_empty() {
        let tok = generate_opaque_token();
        assert_eq!(tok.len(), 64);
        assert_eq!(hash_token(&tok), hash_token(&tok));
        assert_ne!(hash_token(&tok), tok);
    }
}
