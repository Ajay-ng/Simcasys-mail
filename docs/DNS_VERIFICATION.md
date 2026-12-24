# Simca Mail — DNS Verification

> **Last Updated**: 2026-12-18

## 1. Custom Domain Rules
- Only customer-owned domains are accepted (`normalize_custom_domain` in `crates/infrastructure/src/dns.rs` rejects `simcamail.com` and subdomains).
- Ownership verification generates a cryptographically random `simca-verify=<token>`, storing only its SHA-256 hash (`domains.txt_token_hash`) and querying `_simca-verify.<domain>` via real `dig +short TXT`.

## 2. Mail Readiness Checklist
`check_domain_dns_readiness` verifies:
- `MX` records on `<domain>`
- Single `v=spf1` `TXT` record on `<domain>` (detects conflicting multiple SPF records)
- `DKIM` `TXT` record at `simca._domainkey.<domain>`
- `DMARC` `TXT` record at `_dmarc.<domain>`

`domains.mail_enabled` becomes `TRUE` only when ownership and all 4 DNS checks pass.
