# Workflow: Analyze Project (`analyze-project`)

## Purpose
Inspect the **Simca Mail** workspace to map existing architecture, dependencies, module boundaries, technical debt, security risks, and missing components—strictly read-only, without modifying application code.

## Required Inputs
- Target scope (entire repository or specific subsystem/module).
- Any specific concern or question (e.g., readiness for a new phase, dependency audit).

## Step-by-Step Process
1. Read root [`AGENTS.md`](../../AGENTS.md) and [`.agents/README.md`](../README.md).
2. Inspect repository directory tree, workspace manifests (`Cargo.toml`, `package.json`, `docker-compose.yml`), and existing migrations.
3. Map implemented modules across the 3 panels (Super Admin, Org Admin, Employee Workspace), Rust backend services, PostgreSQL schema, Redis workers, and email infrastructure configs.
4. Compare current state against the mandatory technology stack and multi-tenant security requirements.
5. Identify missing components, architectural drift, dependency risks, or security gaps.
6. Compile a structured analysis report.

## Required Checks
- Verify no files were modified during analysis (`git status` clean, if git is initialized).
- Verify all reported file paths and symbol names were directly observed.
- Verify alignment with the mandatory stack (Next.js App Router, TypeScript, HeroUI v3, Tailwind v4, Rust/Axum/Tokio/SQLx, PostgreSQL, Redis, Postfix/Dovecot/Rspamd/ClamAV).

## Expected Outputs
- Summary of existing architecture and implemented modules.
- Dependency and configuration inventory.
- Prioritized list of gaps, risks, and recommended next steps.

## Conditions Requiring Human Approval
- Any proposal to alter the mandatory technology stack.
- Proceeding from analysis to implementation of any identified changes.
