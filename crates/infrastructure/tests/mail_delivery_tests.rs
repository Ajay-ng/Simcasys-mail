use simca_infrastructure::{
    blob_storage::BlobStorage,
    smtp::{
        build_lettre_message, submit_rfc5322_via_smtp, OutgoingAttachment, OutgoingMimeMessage,
        SmtpConfig, SmtpDeliveryOutcome, SmtpTlsMode,
    },
};
use std::time::Duration;
use tokio::net::TcpStream;

#[tokio::test]
async fn blob_storage_local_fallback_roundtrip_and_missing_error() {
    let prev_conn = std::env::var("AZURE_STORAGE_CONNECTION_STRING").ok();
    let prev_acct = std::env::var("AZURE_STORAGE_ACCOUNT_NAME").ok();
    let prev_key = std::env::var("AZURE_STORAGE_ACCOUNT_KEY").ok();
    let prev_cont = std::env::var("AZURE_STORAGE_CONTAINER_NAME").ok();

    std::env::remove_var("AZURE_STORAGE_CONNECTION_STRING");
    std::env::remove_var("AZURE_STORAGE_ACCOUNT_NAME");
    std::env::remove_var("AZURE_STORAGE_ACCOUNT_KEY");
    std::env::remove_var("AZURE_STORAGE_CONTAINER_NAME");

    let storage = BlobStorage::from_env();
    let key = format!("attachments/test-phase1-{}.txt", uuid::Uuid::new_v4());
    let payload = b"simca-phase1-attachment-bytes";

    storage
        .put_blob(&key, "text/plain", payload)
        .await
        .expect("local blob put should succeed");
    let fetched = storage
        .get_blob(&key)
        .await
        .expect("local blob get should succeed");
    assert_eq!(fetched, payload);

    let missing_err = storage
        .get_blob("attachments/non-existent-attachment-phase1.bin")
        .await;
    assert!(missing_err.is_err(), "missing attachment must return an error, not empty bytes");

    let _ = storage.delete_blob(&key).await;

    if let Some(v) = prev_conn {
        std::env::set_var("AZURE_STORAGE_CONNECTION_STRING", v);
    }
    if let Some(v) = prev_acct {
        std::env::set_var("AZURE_STORAGE_ACCOUNT_NAME", v);
    }
    if let Some(v) = prev_key {
        std::env::set_var("AZURE_STORAGE_ACCOUNT_KEY", v);
    }
    if let Some(v) = prev_cont {
        std::env::set_var("AZURE_STORAGE_CONTAINER_NAME", v);
    }
}

#[test]
fn multiple_attachments_preserve_filenames_and_mime_types() {
    let to = vec!["recipient@example.com".to_string()];
    let atts = vec![
        OutgoingAttachment {
            filename: "invoice.pdf",
            content_type: "application/pdf",
            bytes: b"%PDF-1.7",
        },
        OutgoingAttachment {
            filename: "summary.csv",
            content_type: "text/csv",
            bytes: b"col1,col2\n1,2\n",
        },
    ];
    let msg = OutgoingMimeMessage {
        message_id_header: "<multi-att@simcamail.com>",
        from_address: "billing@simcamail.com",
        from_name: "Simca Billing",
        to: &to,
        cc: &[],
        bcc: &[],
        subject: "Multiple Attachments",
        body_text: "See attached.",
        body_html: "<p>See attached.</p>",
        attachments: &atts,
    };

    let built = build_lettre_message(&msg).expect("should build multi-attachment message");
    let raw = String::from_utf8_lossy(&built.formatted()).to_string();
    assert!(raw.contains("invoice.pdf"));
    assert!(raw.contains("application/pdf"));
    assert!(raw.contains("summary.csv"));
    assert!(raw.contains("text/csv"));
}

#[tokio::test]
async fn mailpit_local_smtp_delivery_if_running() {
    let reachable = tokio::time::timeout(
        Duration::from_millis(500),
        TcpStream::connect("127.0.0.1:1025"),
    )
    .await
    .map(|r| r.is_ok())
    .unwrap_or(false);

    if !reachable {
        // Mailpit is not running in this environment; skip live socket assertion.
        return;
    }

    let cfg = SmtpConfig {
        host: "127.0.0.1".to_string(),
        port: 1025,
        ehlo_domain: "simcamail.com".to_string(),
        username: None,
        password: None,
        tls_mode: SmtpTlsMode::None,
        timeout_secs: 5,
        require_tls: false,
    };
    let to = vec!["phase1-test@simcamail.com".to_string()];
    let msg = OutgoingMimeMessage {
        message_id_header: &format!("<phase1-{}@simcamail.com>", uuid::Uuid::new_v4()),
        from_address: "sender@simcamail.com",
        from_name: "Phase 1 Test",
        to: &to,
        cc: &[],
        bcc: &[],
        subject: "Phase 1 Lettre Mailpit Test",
        body_text: "Automated Phase 1 SMTP verification.",
        body_html: "<p>Automated Phase 1 SMTP verification.</p>",
        attachments: &[],
    };

    match submit_rfc5322_via_smtp(&cfg, &msg).await {
        SmtpDeliveryOutcome::Sent { code, .. } => assert_eq!(code, 250),
        other => panic!("expected Mailpit 250 Sent, got {other:?}"),
    }
}
