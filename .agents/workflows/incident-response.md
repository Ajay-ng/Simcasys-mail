# Workflow: Incident Response (`incident-response`)

## Purpose
Provide a calm, structured process for investigating and resolving service outages, mail delivery failures, security incidents, and data integrity issues in **Simca Mail**.

## Required Inputs
- Incident summary, severity, affected panel/service, and observed symptoms/timestamps.

## Step-by-Step Process
1. **Triage & Containment**:
   - Classify severity (SEV-1: outage / active security breach / cross-tenant leak; SEV-2: degraded mail delivery / partial feature outage; SEV-3: minor bug).
   - For suspected security/abuse incidents (compromised mailbox, open relay, cross-tenant bug), immediately contain impact (e.g., suspend compromised account, block abusive IP/outbound queue) with appropriate approval.
2. **Evidence Collection (Read-Only First)**:
   - Inspect structured logs (`request_id`, `organization_id`, status codes), PostgreSQL health/locks, Redis queue/dead-letter depth, and Postfix/Dovecot/Rspamd logs.
   - Preserve forensic logs and audit trails before restarting services if a security breach is suspected.
3. **Root Cause Analysis**:
   - Identify the exact failing component, recent deployment/migration, or external DNS/blacklist change.
4. **Remediation & Verification**:
   - Prepare minimal fix or rollback plan, test in non-production if possible, apply with approval, and verify `/healthz`, `/readyz`, and affected workflows recover.
5. **Post-Incident Review**:
   - Document timeline, root cause, customer impact, and permanent preventive actions (regression tests, alerts, rate limits).

## Required Checks
- Never destroy forensic logs during security triage.
- Confirm tenant data integrity after any recovery or replay operation.

## Expected Outputs
- Incident timeline, root cause analysis, remediation summary, and follow-up action items.

## Conditions Requiring Human Approval
- **Mandatory**: Executing production rollbacks, suspending customer organizations, flushing/deleting mail queues, or running data-repair SQL in production.
