# Workflow: Security Audit (`security-audit`)

## Purpose
Perform a structured security review across Simca Mail's frontend, Rust/Axum APIs, PostgreSQL database, Redis workers, and email infrastructure.

## Required Inputs
- Audit scope (specific feature, PR/diff, panel, or full platform).

## Step-by-Step Process
1. **Authentication & Sessions**: Verify Argon2id password hashing, MFA, rate-limited auth endpoints, and `HttpOnly`/`Secure`/`SameSite` cookie configuration.
2. **Authorization & Multi-Tenancy**: Inspect every endpoint and background job for server-side `organization_id` derivation, RBAC checks (Super Admin vs. Org Admin vs. Employee), and IDOR prevention.
3. **Input & Output Safety**: Check server-side validation, SQLx parameterization, HTML email sanitization/CSP (XSS), and URL-fetching protections (SSRF).
4. **File & Attachment Security**: Verify MIME/size validation, ClamAV scanning, and safe `Content-Disposition` headers.
5. **Secrets & Audit Logging**: Scan for hardcoded secrets, verify encryption of DKIM private keys/tokens, and confirm sensitive actions emit audit logs.
6. **Email Infrastructure**: Check TLS enforcement, open-relay prevention, sender ownership checks, and SPF/DKIM/DMARC/Rspamd posture.
7. **Verification**: Run negative security tests and cross-tenant isolation tests.

## Required Checks
- Zero critical or high-severity tenant-isolation, auth bypass, SQLi, XSS, or open-relay findings.
- Audit log coverage verified for admin, domain, mailbox, and billing changes.

## Expected Outputs
- Security audit report categorized by severity (Critical, High, Medium, Low, Info) with exact file/line references and remediation steps.

## Conditions Requiring Human Approval
- Accepting any known Medium/Low risk with a documented waiver.
- Any release or deployment if Critical/High findings remain open (must be blocked).
