# Simca Mail — Known Issues & Risks

> **Last Updated**: 2026-12-17

## Environment & Tooling Blockers

| ID | Area | Description | Resolution | Status |
| :--- | :--- | :--- | :--- | :--- |
| `ENV-01` | Local Toolchain | `rustc`, `cargo`, `sqlx-cli`, and `docker` are not installed on the current macOS host; Rust backend has not been compiled or tested yet. | Install `rustup`, `sqlx-cli`, and Docker Desktop, then run `docker compose up -d postgres redis`, `sqlx migrate run`, and `cargo test --workspace`. | Open |

## Open Technical Risks

| ID | Area | Risk Description | Planned Mitigation | Status |
| :--- | :--- | :--- | :--- | :--- |
| `RISK-01` | Security | Cross-tenant data leak (IDOR) across shared PostgreSQL tables | Server-side `TenantContext`, composite FKs `(organization_id, id)`, mandatory cross-tenant negative tests | Mitigated in Design / Phase 1 |
| `RISK-02` | Webmail | Stored XSS from arbitrary inbound HTML emails | Server-side allowlist sanitizer + sandboxed iframe + strict CSP | Planned (Phase 3) |
| `RISK-03` | Email Infra | Outbound spam from compromised tenant blacklisting shared IPs | `smtpd_sender_login_maps`, Rspamd outbound scan & rate limits, auto-throttle | Planned (Phase 3) |
| `RISK-04` | Cloud / Infra | Azure blocks outbound port 25 on standard VMs | Plan dedicated Linux mail host/relay with PTR & port 25 before production | Open (Phase 3/6) |
| `RISK-05` | Billing | Concurrent mailbox creation bypassing plan seat limits | `SELECT ... FOR UPDATE` on org subscription/quota row in transaction | Planned (Phase 4) |

## Active Bugs
- None reported in executed frontend tests (`vitest run`: 5/5 passed, `tsc --noEmit`: 0 errors).
