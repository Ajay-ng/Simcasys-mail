use serde::Serialize;
use std::time::Duration;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize)]
pub struct DnsLookupResult {
    pub records: Vec<String>,
    pub matched: bool,
    pub status: &'static str,
    pub detail: String,
}

/// Validates and normalizes a custom domain name (no temporary Simca subdomains allowed).
pub fn normalize_custom_domain(raw: &str) -> Result<String, &'static str> {
    let domain = raw.trim().trim_end_matches('.').to_lowercase();
    if domain.len() < 4 || domain.len() > 253 || !domain.contains('.') {
        return Err("Enter a valid custom domain name (e.g. company.com).");
    }
    if domain == "simcamail.com" || domain.ends_with(".simcamail.com") {
        return Err("Temporary Simca Mail subdomains are not permitted. Use your own domain.");
    }
    let valid_chars = domain
        .chars()
        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '.' || c == '-');
    if !valid_chars || domain.starts_with('-') || domain.ends_with('-') || domain.contains("..") {
        return Err("Domain contains invalid characters.");
    }
    Ok(domain)
}

/// Parses a single `dig +short TXT` output line, reconstructing split DNS character strings
/// such as `"part1" "part2"` into `"part1part2"`.
pub fn parse_dig_txt_line(line: &str) -> String {
    let trimmed = line.trim();
    if !trimmed.starts_with('"') {
        return trimmed.to_string();
    }
    let mut out = String::with_capacity(trimmed.len());
    let mut in_quotes = false;
    let mut escaped = false;
    for ch in trimmed.chars() {
        if escaped {
            out.push(ch);
            escaped = false;
            continue;
        }
        if ch == '\\' && in_quotes {
            escaped = true;
            continue;
        }
        if ch == '"' {
            in_quotes = !in_quotes;
            continue;
        }
        if in_quotes {
            out.push(ch);
        }
    }
    out
}

pub async fn run_dig_with_resolver_and_timeout(
    record_type: &str,
    host: &str,
    resolver: Option<&str>,
    timeout: Duration,
) -> Result<Vec<String>, &'static str> {
    let mut cmd = Command::new("dig");
    cmd.args(["+short", "+time=3", "+tries=1"]);
    if let Some(ns) = resolver {
        cmd.arg(format!("@{ns}"));
    }
    cmd.args([record_type, host]);

    let output = tokio::time::timeout(timeout, cmd.output())
        .await
        .map_err(|_| "dns_timeout")?;

    match output {
        Ok(out) if out.status.success() => Ok(String::from_utf8_lossy(&out.stdout)
            .lines()
            .map(parse_dig_txt_line)
            .filter(|l| !l.is_empty())
            .collect()),
        _ => Err("dns_error"),
    }
}

pub async fn run_dig_with_timeout(
    record_type: &str,
    host: &str,
    timeout: Duration,
) -> Result<Vec<String>, &'static str> {
    run_dig_with_resolver_and_timeout(record_type, host, None, timeout).await
}

/// Queries public DNS resolvers directly (`1.1.1.1`, falling back to `8.8.8.8`)
/// to avoid stale local router or stub-resolver caches, returning `(resolver, result)`.
pub async fn query_public_records(
    record_type: &str,
    host: &str,
    timeout: Duration,
) -> (&'static str, Result<Vec<String>, &'static str>) {
    match run_dig_with_resolver_and_timeout(record_type, host, Some("1.1.1.1"), timeout).await {
        Ok(records) => ("1.1.1.1", Ok(records)),
        Err(_) => (
            "8.8.8.8",
            run_dig_with_resolver_and_timeout(record_type, host, Some("8.8.8.8"), timeout).await,
        ),
    }
}

pub async fn query_public_txt_records(
    host: &str,
    timeout: Duration,
) -> (&'static str, Result<Vec<String>, &'static str>) {
    query_public_records("TXT", host, timeout).await
}

pub fn evaluate_txt_records(
    host: &str,
    records: Vec<String>,
    expected_token: &str,
) -> DnsLookupResult {
    let matched = records.iter().any(|r| r.trim() == expected_token);
    if matched {
        DnsLookupResult {
            records,
            matched: true,
            status: "verified",
            detail: "TXT ownership record verified.".to_string(),
        }
    } else if records.is_empty() {
        DnsLookupResult {
            records,
            matched: false,
            status: "pending_propagation",
            detail: format!("No TXT record found yet at {host}."),
        }
    } else {
        DnsLookupResult {
            records,
            matched: false,
            status: "incorrect",
            detail: format!("TXT record at {host} does not match expected verification token."),
        }
    }
}

pub async fn verify_txt_ownership(domain: &str, expected_token: &str) -> DnsLookupResult {
    let host = format!("_simca-verify.{domain}");
    match run_dig_with_timeout("TXT", &host, Duration::from_secs(5)).await {
        Ok(records) => evaluate_txt_records(&host, records, expected_token),
        Err("dns_timeout") => DnsLookupResult {
            records: Vec::new(),
            matched: false,
            status: "timeout",
            detail: format!("DNS TXT lookup timed out for {host}."),
        },
        Err(_) => DnsLookupResult {
            records: Vec::new(),
            matched: false,
            status: "dns_error",
            detail: format!("DNS TXT lookup failed for {host}."),
        },
    }
}

pub async fn check_mail_dns_readiness(
    domain: &str,
    selector: &str,
) -> (
    DnsLookupResult,
    DnsLookupResult,
    DnsLookupResult,
    DnsLookupResult,
) {
    let timeout = Duration::from_secs(5);
    let (_, mx_res) = query_public_records("MX", domain, timeout).await;
    // Filter out CNAME target lines from `dig +short MX` (real MX lines start with numeric priority).
    let mx_records: Vec<String> = mx_res
        .unwrap_or_default()
        .into_iter()
        .filter(|line| {
            line.split_whitespace()
                .next()
                .and_then(|p| p.parse::<u16>().ok())
                .is_some()
        })
        .collect();
    let mx = DnsLookupResult {
        matched: !mx_records.is_empty(),
        status: if mx_records.is_empty() {
            "not_configured"
        } else {
            "verified"
        },
        detail: if mx_records.is_empty() {
            "No MX records found.".to_string()
        } else {
            format!("Found {} MX record(s).", mx_records.len())
        },
        records: mx_records,
    };

    let (_, txt_res) = query_public_records("TXT", domain, timeout).await;
    let spf_records: Vec<String> = txt_res
        .unwrap_or_default()
        .into_iter()
        .filter(|r| r.to_lowercase().starts_with("v=spf1"))
        .collect();
    let spf = DnsLookupResult {
        matched: spf_records.len() == 1,
        status: match spf_records.len() {
            0 => "not_configured",
            1 => "verified",
            _ => "conflicting",
        },
        detail: match spf_records.len() {
            0 => "No SPF (v=spf1) TXT record found.".to_string(),
            1 => "SPF record detected.".to_string(),
            _ => "Multiple SPF records found; merge into a single v=spf1 record.".to_string(),
        },
        records: spf_records,
    };

    let dkim_host = format!("{selector}._domainkey.{domain}");
    let (_, dkim_res) = query_public_records("TXT", &dkim_host, timeout).await;
    let dkim_records = dkim_res.unwrap_or_default();
    let dkim_ok = dkim_records
        .iter()
        .any(|r| r.contains("v=DKIM1") || r.contains("p="));
    let dkim = DnsLookupResult {
        matched: dkim_ok,
        status: if dkim_ok {
            "verified"
        } else {
            "not_configured"
        },
        detail: if dkim_ok {
            "DKIM public key record detected.".to_string()
        } else {
            format!("No DKIM TXT record found at {dkim_host}.")
        },
        records: dkim_records,
    };

    let dmarc_host = format!("_dmarc.{domain}");
    let (_, dmarc_res) = query_public_records("TXT", &dmarc_host, timeout).await;
    let dmarc_records = dmarc_res.unwrap_or_default();
    let dmarc_ok = dmarc_records
        .iter()
        .any(|r| r.to_lowercase().starts_with("v=dmarc1"));
    let dmarc = DnsLookupResult {
        matched: dmarc_ok,
        status: if dmarc_ok {
            "verified"
        } else {
            "not_configured"
        },
        detail: if dmarc_ok {
            "DMARC policy record detected.".to_string()
        } else {
            format!("No DMARC TXT record found at {dmarc_host}.")
        },
        records: dmarc_records,
    };

    (mx, spf, dkim, dmarc)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_simca_subdomains_and_invalid_domains() {
        assert!(normalize_custom_domain("acme.simcamail.com").is_err());
        assert!(normalize_custom_domain("simcamail.com").is_err());
        assert!(normalize_custom_domain("not a domain").is_err());
        assert_eq!(normalize_custom_domain("  Acme.COM. ").unwrap(), "acme.com");
    }
}
