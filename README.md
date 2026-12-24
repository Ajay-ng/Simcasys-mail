# Simca Mail

Independent, multi-tenant Business Email Hosting and Productivity SaaS platform.

## Architecture & Documentation
- Engineering rules: [`AGENTS.md`](./AGENTS.md)
- Agent system: [`.agents/README.md`](./.agents/README.md)
- Planning & design docs: [`docs/PROJECT_MASTER_PLAN.md`](./docs/PROJECT_MASTER_PLAN.md)
- Progress tracker: [`docs/PROJECT_PROGRESS.md`](./docs/PROJECT_PROGRESS.md)

## Local Development Setup

### Prerequisites
- Rust (stable via `rustup`) & `sqlx-cli`
- Node.js 22+ & `npm`
- Docker & Docker Compose

### 1. Environment & Infrastructure
```bash
cp .env.example .env
docker compose up -d postgres redis
```

### 2. Database Migrations
```bash
cargo install sqlx-cli --no-default-features --features postgres
sqlx migrate run --source database/migrations
```

### 3. Run Backend API & Worker
```bash
cargo run -p simca-backend
# In a separate terminal:
cargo run -p simca-worker
```

### 4. Run Frontend
```bash
cd apps/frontend
npm install
npm run dev
```

### 5. Run Tests
```bash
# Backend unit & PostgreSQL integration tests
cargo test --workspace

# Frontend unit/component tests, build & typecheck
cd apps/frontend && npm test && npm run build && npm run typecheck
```
