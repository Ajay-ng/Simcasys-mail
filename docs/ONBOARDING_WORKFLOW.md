# Simca Mail — Organization Email Setup Workflow

> **Last Updated**: 2026-12-18

## 1. Seven-Step Sidebar Workflow (`/organization-admin/setup` & `/organization/setup`)

| Order | Step Key | Sidebar Title | Optional? | Unlock Prerequisite |
| :---: | :--- | :--- | :---: | :--- |
| 1 | `HOSTING` | Hosting | No | Always available |
| 2 | `SETUP_USERS` | Setup Users | No | Domain TXT ownership verified |
| 3 | `SETUP_GROUPS` | Setup Groups | Yes (`Skip Group Setup`) | Always available |
| 4 | `DNS_MAPPING` | DNS Mapping | No | Domain TXT ownership verified |
| 5 | `EMAIL_MIGRATION` | Email Migration | Yes (`Skip Migration`) | Always available |
| 6 | `EMAIL_ACCESS` | Email Access | No | `EMAIL_PROVISIONING_ENABLED` |
| 7 | `YOU_ARE_ALL_SET` | You're All Set | No | Mandatory steps + `EMAIL_PROVISIONING_ENABLED` |

## 2. Step Statuses & Persistence
Every step status (`NOT_STARTED`, `IN_PROGRESS`, `COMPLETED`, `SKIPPED`, `BLOCKED`, `FAILED`) is computed and persisted in PostgreSQL (`organization_onboarding_progress.step_statuses`) via `recalculate_onboarding_steps`. Skipping `SETUP_GROUPS` or `EMAIL_MIGRATION` calls `POST /api/v1/organization-admin/onboarding/skip` and records an audit event; skipped steps display `SKIPPED` rather than `COMPLETED`.
