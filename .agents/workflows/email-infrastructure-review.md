# Workflow: Email Infrastructure Review (`email-infrastructure-review`)

## Purpose
Review **Simca Mail**'s SMTP, IMAP, Postfix, Dovecot, domain verification, SPF, DKIM, DMARC, spam filtering, and mail delivery architecture for correctness, security, and deliverability.

## Required Inputs
- Mail configuration files, DNS/DKIM workflows, or backend mail-provisioning changes under review.

## Step-by-Step Process
1. **Postfix SMTP Review**: Verify separation of inbound MX (25) and authenticated submission (587/465), TLS enforcement, `smtpd_relay_restrictions` (zero open-relay risk), and `smtpd_sender_login_maps` (preventing `From:` spoofing).
2. **Dovecot IMAP/LMTP Review**: Verify IMAPS (993) TLS, LMTP delivery from Postfix, per-tenant/mailbox storage isolation, Sieve filtering, and quota enforcement.
3. **Domain Verification & DNS**: Verify `TXT` ownership verification prevents domain hijacking across organizations, and validate `MX`, `SPF`, `DKIM`, and `DMARC` generation/checks.
4. **Spam & Malware Filtering**: Verify `Rspamd` milter integration (inbound & outbound), DKIM signing, `ClamAV` attachment scanning, and quarantine/reject policies.
5. **Queues, Retries & Abuse**: Review deferred queue handling, bounce (DSN) processing, outbound rate limiting, and IP/domain reputation monitoring.

## Required Checks
- No open relay paths exist.
- DKIM private keys are encrypted at rest and never logged.
- Outbound mail is rate-limited and scanned to protect sender reputation.

## Expected Outputs
- Email infrastructure review report detailing configuration status, deliverability risks, security findings, and required remediations.

## Conditions Requiring Human Approval
- **Mandatory**: Exposing any mail server to the public internet, modifying production DNS/MX records, or activating live outbound mail delivery.
