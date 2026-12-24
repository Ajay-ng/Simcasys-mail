use lettre::{
    message::{header::ContentType, Attachment, Mailbox, Message, MultiPart, SinglePart},
    transport::smtp::{
        authentication::Credentials,
        client::{Tls, TlsParameters},
        extension::ClientId,
        Error as LettreSmtpError,
    },
    AsyncSmtpTransport, AsyncTransport, Tokio1Executor,
};
use std::{env, fmt, time::Duration};
use tracing::{error, info};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SmtpTlsMode {
    /// Plaintext SMTP (for local development tools such as Mailpit on 127.0.0.1:1025).
    None,
    /// Mandatory STARTTLS upgrade with full TLS certificate validation. Never downgrades.
    StartTls,
    /// Implicit TLS (SMTPS, typically port 465) with full TLS certificate validation.
    ImplicitTls,
}

impl SmtpTlsMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::None => "none",
            Self::StartTls => "starttls",
            Self::ImplicitTls => "tls",
        }
    }
}

#[derive(Clone)]
pub struct SmtpConfig {
    pub host: String,
    pub port: u16,
    pub ehlo_domain: String,
    pub username: Option<String>,
    pub password: Option<String>,
    pub tls_mode: SmtpTlsMode,
    pub timeout_secs: u64,
    pub require_tls: bool,
}

impl fmt::Debug for SmtpConfig {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("SmtpConfig")
            .field("host", &self.host)
            .field("port", &self.port)
            .field("ehlo_domain", &self.ehlo_domain)
            .field("username", &self.username)
            .field("password", &self.password.as_ref().map(|_| "[REDACTED]"))
            .field("tls_mode", &self.tls_mode)
            .field("timeout_secs", &self.timeout_secs)
            .field("require_tls", &self.require_tls)
            .finish()
    }
}

fn is_local_smtp_host(host: &str) -> bool {
    let h = host.trim().to_ascii_lowercase();
    h == "127.0.0.1" || h == "localhost" || h == "::1" || h == "mailpit"
}

impl SmtpConfig {
    pub fn from_env() -> Option<Self> {
        let host = env::var("SMTP_HOST").ok()?.trim().to_string();
        if host.is_empty() {
            return None;
        }
        let port = env::var("SMTP_PORT")
            .ok()
            .and_then(|v| v.parse::<u16>().ok())
            .unwrap_or(587);
        let ehlo_domain = env::var("SMTP_EHLO_DOMAIN")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| "simcamail.com".to_string());
        let username = env::var("SMTP_USERNAME")
            .ok()
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty());
        let password = env::var("SMTP_PASSWORD")
            .ok()
            .filter(|v| !v.trim().is_empty());

        let is_production = env::var("APP_ENV")
            .or_else(|_| env::var("RUST_ENV"))
            .map(|v| v.eq_ignore_ascii_case("production"))
            .unwrap_or(false);
        let require_tls = env::var("SMTP_REQUIRE_TLS")
            .map(|v| v.eq_ignore_ascii_case("true") || v == "1")
            .unwrap_or(is_production || !is_local_smtp_host(&host));

        let tls_mode = match env::var("SMTP_TLS_MODE")
            .ok()
            .map(|v| v.trim().to_ascii_lowercase())
            .as_deref()
        {
            Some("none") | Some("plain") => SmtpTlsMode::None,
            Some("starttls") => SmtpTlsMode::StartTls,
            Some("tls") | Some("smtps") | Some("implicit") => SmtpTlsMode::ImplicitTls,
            _ => {
                if is_local_smtp_host(&host) && port == 1025 {
                    SmtpTlsMode::None
                } else if port == 465 {
                    SmtpTlsMode::ImplicitTls
                } else {
                    SmtpTlsMode::StartTls
                }
            }
        };

        let timeout_secs = env::var("SMTP_TIMEOUT_SECS")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .filter(|&v| v > 0)
            .unwrap_or(15);

        Some(Self {
            host,
            port,
            ehlo_domain,
            username,
            password,
            tls_mode,
            timeout_secs,
            require_tls,
        })
    }

    /// Validates SMTP configuration for startup safety. Never silently downgrades production
    /// connections to plaintext.
    pub fn validate(&self) -> Result<(), String> {
        if self.host.trim().is_empty() {
            return Err("SMTP_HOST must not be empty".to_string());
        }
        if self.port == 0 {
            return Err("SMTP_PORT must be between 1 and 65535".to_string());
        }
        if self.ehlo_domain.trim().is_empty() {
            return Err("SMTP_EHLO_DOMAIN must not be empty".to_string());
        }
        if self.timeout_secs == 0 {
            return Err("SMTP_TIMEOUT_SECS must be greater than 0".to_string());
        }
        match (&self.username, &self.password) {
            (Some(_), None) => {
                return Err("SMTP_PASSWORD must be set when SMTP_USERNAME is configured".to_string())
            }
            (None, Some(_)) => {
                return Err("SMTP_USERNAME must be set when SMTP_PASSWORD is configured".to_string())
            }
            _ => {}
        }
        if self.require_tls && self.tls_mode == SmtpTlsMode::None {
            return Err(format!(
                "Insecure SMTP_TLS_MODE=none is not permitted when TLS is required for host '{}'",
                self.host
            ));
        }
        Ok(())
    }

    pub fn from_env_validated() -> Result<Option<Self>, String> {
        match Self::from_env() {
            Some(cfg) => {
                cfg.validate()?;
                Ok(Some(cfg))
            }
            None => Ok(None),
        }
    }
}

pub struct OutgoingAttachment<'a> {
    pub filename: &'a str,
    pub content_type: &'a str,
    pub bytes: &'a [u8],
}

pub struct OutgoingMimeMessage<'a> {
    pub message_id_header: &'a str,
    pub from_address: &'a str,
    pub from_name: &'a str,
    pub to: &'a [String],
    pub cc: &'a [String],
    pub bcc: &'a [String],
    pub subject: &'a str,
    pub body_text: &'a str,
    pub body_html: &'a str,
    pub attachments: &'a [OutgoingAttachment<'a>],
}

#[derive(Debug, Clone)]
pub enum SmtpDeliveryOutcome {
    Sent { code: u16, response: String },
    Bounced { code: u16, response: String },
    Failed { code: Option<u16>, response: String },
}

fn parse_mailbox(address: &str, display_name: Option<&str>) -> Result<Mailbox, String> {
    let parsed_addr = address
        .trim()
        .parse()
        .map_err(|e| format!("Invalid email address '{}': {e}", address.trim()))?;
    let clean_name = display_name
        .map(|n| n.replace(['\r', '\n', '"'], "").trim().to_string())
        .filter(|n| !n.is_empty());
    Ok(Mailbox::new(clean_name, parsed_addr))
}

pub fn build_lettre_message(msg: &OutgoingMimeMessage<'_>) -> Result<Message, String> {
    let from_mbx = parse_mailbox(msg.from_address, Some(msg.from_name))?;
    let mut builder = Message::builder()
        .from(from_mbx)
        .subject(msg.subject.replace(['\r', '\n'], " "))
        .message_id(Some(msg.message_id_header.to_string()));

    for addr in msg.to {
        builder = builder.to(parse_mailbox(addr, None)?);
    }
    for addr in msg.cc {
        builder = builder.cc(parse_mailbox(addr, None)?);
    }
    for addr in msg.bcc {
        builder = builder.bcc(parse_mailbox(addr, None)?);
    }

    let text_part = if msg.body_text.trim().is_empty() && !msg.body_html.trim().is_empty() {
        "Please view this message in an HTML-capable email client.".to_string()
    } else {
        msg.body_text.to_string()
    };

    let body_part = if !msg.body_html.trim().is_empty() {
        MultiPart::alternative_plain_html(text_part, msg.body_html.to_string())
    } else {
        MultiPart::mixed().singlepart(SinglePart::plain(text_part))
    };

    let email = if msg.attachments.is_empty() {
        builder
            .multipart(body_part)
            .map_err(|e| format!("Failed to construct email message: {e}"))?
    } else {
        let mut mixed = MultiPart::mixed().multipart(body_part);
        for att in msg.attachments {
            let safe_name = att.filename.replace(['\r', '\n', '"'], "_");
            let content_type = att
                .content_type
                .parse::<ContentType>()
                .unwrap_or_else(|_| ContentType::parse("application/octet-stream").expect("valid fallback MIME"));
            let attachment = Attachment::new(safe_name).body(att.bytes.to_vec(), content_type);
            mixed = mixed.singlepart(attachment);
        }
        builder
            .multipart(mixed)
            .map_err(|e| format!("Failed to construct multipart email message: {e}"))?
    };

    Ok(email)
}

fn classify_lettre_error(err: &LettreSmtpError) -> SmtpDeliveryOutcome {
    let code = err.status().and_then(|s| s.to_string().parse::<u16>().ok());
    let detail = err.to_string();
    if err.is_permanent() || matches!(code, Some(c) if (500..=599).contains(&c)) {
        SmtpDeliveryOutcome::Bounced {
            code: code.unwrap_or(550),
            response: detail,
        }
    } else {
        SmtpDeliveryOutcome::Failed {
            code,
            response: detail,
        }
    }
}

fn build_transport(cfg: &SmtpConfig) -> Result<AsyncSmtpTransport<Tokio1Executor>, String> {
    cfg.validate()?;

    let mut builder = match cfg.tls_mode {
        SmtpTlsMode::None => AsyncSmtpTransport::<Tokio1Executor>::builder_dangerous(&cfg.host),
        SmtpTlsMode::StartTls => {
            let tls_params = TlsParameters::new(cfg.host.clone())
                .map_err(|e| format!("Failed to initialize TLS parameters: {e}"))?;
            AsyncSmtpTransport::<Tokio1Executor>::starttls_relay(&cfg.host)
                .map_err(|e| format!("Failed to configure STARTTLS relay: {e}"))?
                .tls(Tls::Required(tls_params))
        }
        SmtpTlsMode::ImplicitTls => {
            let tls_params = TlsParameters::new(cfg.host.clone())
                .map_err(|e| format!("Failed to initialize TLS parameters: {e}"))?;
            AsyncSmtpTransport::<Tokio1Executor>::relay(&cfg.host)
                .map_err(|e| format!("Failed to configure implicit TLS relay: {e}"))?
                .tls(Tls::Wrapper(tls_params))
        }
    };

    builder = builder
        .port(cfg.port)
        .timeout(Some(Duration::from_secs(cfg.timeout_secs)))
        .hello_name(ClientId::Domain(cfg.ehlo_domain.clone()));

    if let (Some(user), Some(pass)) = (&cfg.username, &cfg.password) {
        builder = builder.credentials(Credentials::new(user.clone(), pass.clone()));
    }

    Ok(builder.build())
}

/// Submits an RFC 5322 email via SMTP using `lettre` with Tokio + rustls.
/// Supports local plaintext Mailpit (`127.0.0.1:1025`) and mandatory STARTTLS / implicit TLS
/// with full certificate validation in production.
pub async fn submit_rfc5322_via_smtp(
    cfg: &SmtpConfig,
    msg: &OutgoingMimeMessage<'_>,
) -> SmtpDeliveryOutcome {
    let email = match build_lettre_message(msg) {
        Ok(m) => m,
        Err(reason) => {
            return SmtpDeliveryOutcome::Failed {
                code: None,
                response: reason,
            };
        }
    };

    let transport = match build_transport(cfg) {
        Ok(t) => t,
        Err(reason) => {
            error!(host = %cfg.host, port = cfg.port, tls_mode = cfg.tls_mode.as_str(), "invalid SMTP transport configuration");
            return SmtpDeliveryOutcome::Failed {
                code: None,
                response: reason,
            };
        }
    };

    match transport.send(email).await {
        Ok(resp) => {
            let code = resp.code().to_string().parse::<u16>().unwrap_or(250);
            let message_text = resp.message().collect::<Vec<_>>().join(" ");
            info!(
                host = %cfg.host,
                port = cfg.port,
                tls_mode = cfg.tls_mode.as_str(),
                smtp_code = code,
                "SMTP submission accepted"
            );
            SmtpDeliveryOutcome::Sent {
                code,
                response: if message_text.is_empty() {
                    "250 OK".to_string()
                } else {
                    message_text
                },
            }
        }
        Err(err) => {
            let outcome = classify_lettre_error(&err);
            error!(
                host = %cfg.host,
                port = cfg.port,
                tls_mode = cfg.tls_mode.as_str(),
                "SMTP submission failed: {}",
                err
            );
            outcome
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
    use tokio::net::TcpListener;

    #[test]
    fn smtp_config_debug_redacts_password() {
        let cfg = SmtpConfig {
            host: "smtp.simcamail.com".to_string(),
            port: 587,
            ehlo_domain: "simcamail.com".to_string(),
            username: Some("postmaster".to_string()),
            password: Some("super-secret-password".to_string()),
            tls_mode: SmtpTlsMode::StartTls,
            timeout_secs: 15,
            require_tls: true,
        };
        let formatted = format!("{cfg:?}");
        assert!(!formatted.contains("super-secret-password"));
        assert!(formatted.contains("[REDACTED]"));
    }

    #[test]
    fn smtp_config_rejects_plaintext_when_tls_required() {
        let cfg = SmtpConfig {
            host: "smtp.example.com".to_string(),
            port: 587,
            ehlo_domain: "example.com".to_string(),
            username: None,
            password: None,
            tls_mode: SmtpTlsMode::None,
            timeout_secs: 15,
            require_tls: true,
        };
        let err = cfg.validate().unwrap_err();
        assert!(err.contains("Insecure SMTP_TLS_MODE=none"));
    }

    #[test]
    fn smtp_config_allows_local_mailpit_without_tls() {
        let cfg = SmtpConfig {
            host: "127.0.0.1".to_string(),
            port: 1025,
            ehlo_domain: "simcamail.com".to_string(),
            username: None,
            password: None,
            tls_mode: SmtpTlsMode::None,
            timeout_secs: 15,
            require_tls: false,
        };
        assert!(cfg.validate().is_ok());
    }

    #[test]
    fn smtp_config_rejects_partial_credentials() {
        let cfg = SmtpConfig {
            host: "smtp.example.com".to_string(),
            port: 587,
            ehlo_domain: "example.com".to_string(),
            username: Some("user".to_string()),
            password: None,
            tls_mode: SmtpTlsMode::StartTls,
            timeout_secs: 15,
            require_tls: true,
        };
        assert!(cfg.validate().is_err());
    }

    #[test]
    fn build_lettre_message_preserves_attachments_and_headers() {
        let to = vec!["alice@example.com".to_string()];
        let cc = vec!["bob@example.com".to_string()];
        let bcc = vec!["audit@example.com".to_string()];
        let atts = vec![OutgoingAttachment {
            filename: "report.pdf",
            content_type: "application/pdf",
            bytes: b"%PDF-1.4 test",
        }];
        let msg = OutgoingMimeMessage {
            message_id_header: "<test-1@simcamail.com>",
            from_address: "sender@simcamail.com",
            from_name: "Simca Sender",
            to: &to,
            cc: &cc,
            bcc: &bcc,
            subject: "Quarterly Report",
            body_text: "Hello",
            body_html: "<p>Hello</p>",
            attachments: &atts,
        };

        let built = build_lettre_message(&msg).expect("should build message");
        let raw = String::from_utf8_lossy(&built.formatted()).to_string();
        assert!(raw.contains("From: \"Simca Sender\" <sender@simcamail.com>"));
        assert!(raw.contains("To: alice@example.com"));
        assert!(raw.contains("Cc: bob@example.com"));
        assert!(!raw.contains("audit@example.com"));
        assert!(raw.contains("application/pdf"));
        assert!(raw.contains("report.pdf"));
    }

    async fn spawn_mock_smtp_server(final_data_response: &'static str) -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        tokio::spawn(async move {
            if let Ok((stream, _)) = listener.accept().await {
                let (reader, mut writer) = stream.into_split();
                let mut lines = BufReader::new(reader).lines();
                let _ = writer.write_all(b"220 mock.smtp ESMTP\r\n").await;
                let mut in_data = false;
                while let Ok(Some(line)) = lines.next_line().await {
                    if in_data {
                        if line == "." {
                            in_data = false;
                            let _ = writer.write_all(final_data_response.as_bytes()).await;
                        }
                        continue;
                    }
                    let upper = line.to_ascii_uppercase();
                    if upper.starts_with("EHLO") || upper.starts_with("HELO") {
                        let _ = writer
                            .write_all(b"250-mock.smtp\r\n250-SIZE 35882577\r\n250 8BITMIME\r\n")
                            .await;
                    } else if upper.starts_with("MAIL FROM:") || upper.starts_with("RCPT TO:") {
                        let _ = writer.write_all(b"250 2.1.0 Ok\r\n").await;
                    } else if upper == "DATA" {
                        in_data = true;
                        let _ = writer
                            .write_all(b"354 End data with <CR><LF>.<CR><LF>\r\n")
                            .await;
                    } else if upper == "QUIT" {
                        let _ = writer.write_all(b"221 2.0.0 Bye\r\n").await;
                        break;
                    } else {
                        let _ = writer.write_all(b"250 Ok\r\n").await;
                    }
                }
            }
        });
        port
    }

    #[tokio::test]
    async fn smtp_submit_handles_success_temporary_and_permanent_responses() {
        let to = vec!["dest@example.com".to_string()];
        let msg = OutgoingMimeMessage {
            message_id_header: "<m1@simcamail.com>",
            from_address: "src@simcamail.com",
            from_name: "Src",
            to: &to,
            cc: &[],
            bcc: &[],
            subject: "Test",
            body_text: "Body",
            body_html: "",
            attachments: &[],
        };

        // 1. Success (250)
        let ok_port = spawn_mock_smtp_server("250 2.0.0 Queued\r\n").await;
        let ok_cfg = SmtpConfig {
            host: "127.0.0.1".to_string(),
            port: ok_port,
            ehlo_domain: "simcamail.com".to_string(),
            username: None,
            password: None,
            tls_mode: SmtpTlsMode::None,
            timeout_secs: 5,
            require_tls: false,
        };
        match submit_rfc5322_via_smtp(&ok_cfg, &msg).await {
            SmtpDeliveryOutcome::Sent { code, .. } => assert_eq!(code, 250),
            other => panic!("expected Sent, got {other:?}"),
        }

        // 2. Permanent failure (550) -> Bounced
        let bounce_port = spawn_mock_smtp_server("550 5.1.1 User unknown\r\n").await;
        let bounce_cfg = SmtpConfig {
            port: bounce_port,
            ..ok_cfg.clone()
        };
        match submit_rfc5322_via_smtp(&bounce_cfg, &msg).await {
            SmtpDeliveryOutcome::Bounced { code, .. } => assert_eq!(code, 550),
            other => panic!("expected Bounced, got {other:?}"),
        }

        // 3. Temporary failure (451) -> Failed (retryable)
        let temp_port = spawn_mock_smtp_server("451 4.3.0 Temporary lookup failure\r\n").await;
        let temp_cfg = SmtpConfig {
            port: temp_port,
            ..ok_cfg
        };
        match submit_rfc5322_via_smtp(&temp_cfg, &msg).await {
            SmtpDeliveryOutcome::Failed { code, .. } => assert_eq!(code, Some(451)),
            other => panic!("expected Failed, got {other:?}"),
        }
    }
}
