---
name: email-security
description: >-
  Implements spam prevention, malware scanning, email authentication, delivery
  reputation protection, and abuse detection using Rspamd and ClamAV. Use when
  configuring inbound/outbound filtering, attachment scanning, rate limits, or
  anti-abuse workflows.
---

# Email Security Skill

## When to Use
Use this skill whenever designing or reviewing spam filtering, virus/malware scanning, attachment handling, outbound abuse prevention, or sender reputation controls.

## Engineering Rules
- Integrate **Rspamd** (via Postfix milter) for inbound/outbound spam scoring, greylisting, DKIM signing/verification, SPF/DMARC/ARC evaluation, and per-user/per-org rate limiting.
- Integrate **ClamAV** (via `clamd` / Rspamd antivirus module) to scan all inbound and outbound attachments.
- Quarantine or reject high-risk malware attachments; never silently deliver infected files.

## Recommended Implementation Patterns
- **Inbound Pipeline**: Postfix (port 25) -> Rspamd milter (SPF/DKIM/DMARC + spam score + ClamAV scan) -> Reject high-score spam / Quarantine or flag (`X-Spam-Status`) -> Dovecot LMTP + Sieve (route to Junk folder).
- **Outbound Pipeline**: Authenticated Submission (587/465) -> Sender ownership check -> Rspamd outbound scan & rate limit -> DKIM signing -> Outbound delivery queue.
- **Abuse & Reputation Protection**:
  - Enforce per-mailbox and per-organization daily/hourly outbound recipient limits scaled by plan and account age/trust.
  - Monitor bounce rates and spam-complaint feedback loops; automatically throttle or suspend compromised mailboxes and alert Org Admins + Super Admins.
- **Attachment Security**:
  - Validate MIME types and magic bytes, enforce max message/attachment sizes, and strip/block dangerous executable extensions where policy dictates.
  - Serve webmail attachment downloads from a separate/safe origin or with `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.

## Security Considerations
- Sanitize HTML email content before rendering in the Employee Workspace to prevent XSS and tracking-pixel leaks (block external remote images by default with user opt-in).
- Protect DKIM private keys and Rspamd controller endpoints from unauthorized access.

## Testing Requirements
- Test EICAR test signature detection with ClamAV in isolated test environments.
- Test Rspamd action thresholds (reject, add header, greylist) and outbound rate-limit triggers.

## Common Mistakes to Avoid
- Skipping outbound scanning (compromised customer accounts will destroy shared IP reputation).
- Rendering HTML attachments inline in the same origin as the webmail app.
- Failing open (delivering unscanned mail) when ClamAV/Rspamd is unreachable without an explicit policy decision.

## Official Documentation
- [Rspamd Documentation](https://rspamd.com/doc/)
- [ClamAV Documentation](https://docs.clamav.net/)
