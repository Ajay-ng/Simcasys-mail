use chrono::Utc;
use reqwest::Client;
use sha2::{Digest, Sha256};
use simca_domain::{AppError, DomainResult};
use std::path::PathBuf;
use tracing::{info, warn};

const AZURE_API_VERSION: &str = "2023-11-03";

#[derive(Debug, Clone)]
pub struct AzureBlobConfig {
    pub account_name: String,
    pub account_key_bytes: Vec<u8>,
    pub container_name: String,
    pub endpoint_suffix: String,
}

impl AzureBlobConfig {
    pub fn from_env() -> Option<Self> {
        let container_name = std::env::var("AZURE_STORAGE_CONTAINER_NAME")
            .ok()
            .map(|s| s.trim().trim_matches('"').to_string())
            .filter(|s| !s.is_empty())?;

        let mut account_name = std::env::var("AZURE_STORAGE_ACCOUNT_NAME")
            .ok()
            .map(|s| s.trim().trim_matches('"').to_string())
            .filter(|s| !s.is_empty());

        let mut account_key = std::env::var("AZURE_STORAGE_ACCOUNT_KEY")
            .ok()
            .map(|s| s.trim().trim_matches('"').to_string())
            .filter(|s| !s.is_empty());

        let mut endpoint_suffix = "core.windows.net".to_string();

        if let Ok(conn_str) = std::env::var("AZURE_STORAGE_CONNECTION_STRING") {
            let trimmed = conn_str.trim().trim_matches('"');
            if !trimmed.is_empty() {
                for part in trimmed.split(';') {
                    if let Some((k, v)) = part.split_once('=') {
                        match k.trim() {
                            "AccountName" if account_name.is_none() => {
                                let val = v.trim().to_string();
                                if !val.is_empty() {
                                    account_name = Some(val);
                                }
                            }
                            "AccountKey" if account_key.is_none() => {
                                let val = v.trim().to_string();
                                if !val.is_empty() {
                                    account_key = Some(val);
                                }
                            }
                            "EndpointSuffix" => {
                                let val = v.trim();
                                if !val.is_empty() {
                                    endpoint_suffix = val.to_string();
                                }
                            }
                            _ => {}
                        }
                    }
                }
            }
        }

        let account_name = account_name?;
        let account_key = account_key?;
        let account_key_bytes = base64_decode(&account_key).ok()?;

        Some(Self {
            account_name,
            account_key_bytes,
            container_name,
            endpoint_suffix,
        })
    }

    fn blob_url(&self, blob_key: &str) -> String {
        let clean_key = blob_key.trim_start_matches('/');
        format!(
            "https://{}.blob.{}/{}/{}",
            self.account_name, self.endpoint_suffix, self.container_name, clean_key
        )
    }

    fn sign_shared_key(
        &self,
        method: &str,
        blob_key: &str,
        content_length: Option<usize>,
        content_type: Option<&str>,
        x_ms_date: &str,
        extra_headers: &[(&str, &str)],
    ) -> String {
        let len_str = content_length
            .filter(|&n| n > 0)
            .map(|n| n.to_string())
            .unwrap_or_default();
        let ct_str = content_type.unwrap_or("");

        let mut canonical_headers = String::new();
        let mut hdrs: Vec<(String, String)> = extra_headers
            .iter()
            .map(|(k, v)| (k.to_lowercase(), v.trim().to_string()))
            .collect();
        hdrs.push(("x-ms-date".to_string(), x_ms_date.to_string()));
        hdrs.push(("x-ms-version".to_string(), AZURE_API_VERSION.to_string()));
        hdrs.sort_by(|a, b| a.0.cmp(&b.0));

        for (k, v) in hdrs {
            canonical_headers.push_str(&format!("{k}:{v}\n"));
        }

        let clean_key = blob_key.trim_start_matches('/');
        let canonical_resource = format!(
            "/{}/{}/{}",
            self.account_name, self.container_name, clean_key
        );

        let string_to_sign = format!(
            "{method}\n\n\n{len_str}\n\n{ct_str}\n\n\n\n\n\n\n{canonical_headers}{canonical_resource}"
        );

        let sig_bytes = hmac_sha256(&self.account_key_bytes, string_to_sign.as_bytes());
        format!(
            "SharedKey {}:{}",
            self.account_name,
            base64_encode(&sig_bytes)
        )
    }
}

pub enum BlobStorage {
    Azure {
        config: AzureBlobConfig,
        client: Client,
    },
    Local {
        base_dir: PathBuf,
    },
}

impl BlobStorage {
    pub fn from_env() -> Self {
        if let Some(config) = AzureBlobConfig::from_env() {
            info!(
                account = %config.account_name,
                container = %config.container_name,
                "Azure Blob Storage configured for attachments and profile photos"
            );
            Self::Azure {
                config,
                client: Client::new(),
            }
        } else {
            Self::Local {
                base_dir: PathBuf::from("uploads"),
            }
        }
    }

    pub async fn put_blob(
        &self,
        blob_key: &str,
        content_type: &str,
        bytes: &[u8],
    ) -> DomainResult<()> {
        match self {
            Self::Azure { config, client } => {
                let x_ms_date = Utc::now().format("%a, %d %b %Y %H:%M:%S GMT").to_string();
                let auth = config.sign_shared_key(
                    "PUT",
                    blob_key,
                    Some(bytes.len()),
                    Some(content_type),
                    &x_ms_date,
                    &[("x-ms-blob-type", "BlockBlob")],
                );
                let resp = client
                    .put(config.blob_url(blob_key))
                    .header("Authorization", auth)
                    .header("x-ms-date", x_ms_date)
                    .header("x-ms-version", AZURE_API_VERSION)
                    .header("x-ms-blob-type", "BlockBlob")
                    .header("Content-Type", content_type)
                    .header("Content-Length", bytes.len().to_string())
                    .body(bytes.to_vec())
                    .send()
                    .await
                    .map_err(AppError::internal)?;

                if !resp.status().is_success() {
                    let status = resp.status();
                    let body = resp.text().await.unwrap_or_default();
                    warn!(status = %status, body = %body, "Azure Blob PUT returned error");
                    return Err(AppError::internal(std::io::Error::other(format!(
                        "Azure Blob upload failed with status {status}"
                    ))));
                }
                Ok(())
            }
            Self::Local { base_dir } => {
                let path = base_dir.join(blob_key.trim_start_matches('/'));
                if let Some(parent) = path.parent() {
                    tokio::fs::create_dir_all(parent)
                        .await
                        .map_err(AppError::internal)?;
                }
                tokio::fs::write(&path, bytes)
                    .await
                    .map_err(AppError::internal)?;
                Ok(())
            }
        }
    }

    pub async fn get_blob(&self, blob_key: &str) -> DomainResult<Vec<u8>> {
        match self {
            Self::Azure { config, client } => {
                let x_ms_date = Utc::now().format("%a, %d %b %Y %H:%M:%S GMT").to_string();
                let auth = config.sign_shared_key("GET", blob_key, None, None, &x_ms_date, &[]);
                let resp = client
                    .get(config.blob_url(blob_key))
                    .header("Authorization", auth)
                    .header("x-ms-date", x_ms_date)
                    .header("x-ms-version", AZURE_API_VERSION)
                    .send()
                    .await
                    .map_err(AppError::internal)?;

                if resp.status() == reqwest::StatusCode::NOT_FOUND {
                    return Err(AppError::NotFound);
                }
                if !resp.status().is_success() {
                    return Err(AppError::internal(std::io::Error::other(format!(
                        "Azure Blob download failed with status {}",
                        resp.status()
                    ))));
                }
                let data = resp.bytes().await.map_err(AppError::internal)?;
                Ok(data.to_vec())
            }
            Self::Local { base_dir } => {
                let path = base_dir.join(blob_key.trim_start_matches('/'));
                tokio::fs::read(&path).await.map_err(|_| AppError::NotFound)
            }
        }
    }

    pub async fn delete_blob(&self, blob_key: &str) -> DomainResult<()> {
        match self {
            Self::Azure { config, client } => {
                let x_ms_date = Utc::now().format("%a, %d %b %Y %H:%M:%S GMT").to_string();
                let auth = config.sign_shared_key("DELETE", blob_key, None, None, &x_ms_date, &[]);
                let resp = client
                    .delete(config.blob_url(blob_key))
                    .header("Authorization", auth)
                    .header("x-ms-date", x_ms_date)
                    .header("x-ms-version", AZURE_API_VERSION)
                    .send()
                    .await
                    .map_err(AppError::internal)?;
                if resp.status() == reqwest::StatusCode::NOT_FOUND || resp.status().is_success() {
                    Ok(())
                } else {
                    Err(AppError::internal(std::io::Error::other(format!(
                        "Azure Blob delete failed with status {}",
                        resp.status()
                    ))))
                }
            }
            Self::Local { base_dir } => {
                let path = base_dir.join(blob_key.trim_start_matches('/'));
                let _ = tokio::fs::remove_file(&path).await;
                Ok(())
            }
        }
    }
}

fn hmac_sha256(key: &[u8], data: &[u8]) -> [u8; 32] {
    const BLOCK: usize = 64;
    let mut k_pad = [0u8; BLOCK];
    if key.len() > BLOCK {
        let hashed = Sha256::digest(key);
        k_pad[..32].copy_from_slice(&hashed);
    } else {
        k_pad[..key.len()].copy_from_slice(key);
    }

    let mut i_key_pad = [0x36u8; BLOCK];
    let mut o_key_pad = [0x5cu8; BLOCK];
    for i in 0..BLOCK {
        i_key_pad[i] ^= k_pad[i];
        o_key_pad[i] ^= k_pad[i];
    }

    let mut inner = Sha256::new();
    inner.update(i_key_pad);
    inner.update(data);
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(o_key_pad);
    outer.update(inner_hash);
    outer.finalize().into()
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = *chunk.get(1).unwrap_or(&0) as usize;
        let b2 = *chunk.get(2).unwrap_or(&0) as usize;
        out.push(TABLE[b0 >> 2] as char);
        out.push(TABLE[((b0 & 0x03) << 4) | (b1 >> 4)] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((b1 & 0x0f) << 2) | (b2 >> 6)] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[b2 & 0x3f] as char
        } else {
            '='
        });
    }
    out
}

fn base64_decode(input: &str) -> Result<Vec<u8>, ()> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;
    for b in input.bytes() {
        if b == b'=' || b.is_ascii_whitespace() {
            continue;
        }
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return Err(()),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
            buf &= (1 << bits) - 1;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hmac_sha256_and_base64_roundtrip() {
        let encoded = base64_encode(b"simca-azure-key");
        let decoded = base64_decode(&encoded).expect("valid base64");
        assert_eq!(decoded, b"simca-azure-key");

        let sig = hmac_sha256(b"key", b"message");
        assert_eq!(sig.len(), 32);
    }

    #[test]
    fn azure_config_parses_shared_key_signature() {
        let cfg = AzureBlobConfig {
            account_name: "simcastorage".to_string(),
            account_key_bytes: b"secretkey1234567".to_vec(),
            container_name: "simca-mail".to_string(),
            endpoint_suffix: "core.windows.net".to_string(),
        };
        let auth = cfg.sign_shared_key(
            "PUT",
            "avatars/test.png",
            Some(128),
            Some("image/png"),
            "Thu, 24 Dec 2026 10:00:00 GMT",
            &[("x-ms-blob-type", "BlockBlob")],
        );
        assert!(auth.starts_with("SharedKey simcastorage:"));
        assert_eq!(
            cfg.blob_url("avatars/test.png"),
            "https://simcastorage.blob.core.windows.net/simca-mail/avatars/test.png"
        );
    }
}
