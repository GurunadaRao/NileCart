# NileCaer Project Rules & Context

Welcome, Agent! This repository holds the codebase for **NileCaer**, a distributed e-commerce platform built as a microservices architecture. Below are the key engineering practices, technology stack rules, and instructions to follow when writing code in this repository.

---

## 1. Technology Stack Constraints

- **Backend Framework**: Express.js with TypeScript (`NodeNext` module resolution).
- **Monorepo Manager**: Turborepo with `pnpm` workspaces.
- **Microservices**:
  - `apps/identity`: Authentication, sessions, role management. Uses **Redis** for sessions and **PostgreSQL** for user credentials.
  - `apps/catalog`: Product search. Uses **PostgreSQL** (writes) and **Elasticsearch** (reads/search) with Event-driven CQRS.
  - `apps/cart`: Shopping cart management. Uses **Redis** (TTL expiration).
  - `apps/inventory`: Stock level management. Uses **PostgreSQL** + **Redis** (hot-SKU gates) with a Two-Phase Reservation model.
  - `apps/order`: Checkout coordinator. Coordinates the Saga Pattern using **PostgreSQL** for state persistence and transactional outbox.
  - `apps/payment`: Processing engine. Uses **PostgreSQL**.
  - `apps/notification`: Append-only notifications log. Uses **Cassandra**.
- **Event Bus**: Apache Kafka (KRaft mode).
- **Shared Libraries**: Located in `packages/*` (e.g., `@nilecaer/logger`, `@nilecaer/errors`).

---

## 2. Engineering Guidelines

### A. Code Style & TypeScript
- Write clean, type-safe TypeScript code.
- Prefer explicit return types on functions.
- Maintain existing codebase comments and docstrings.
- Always use the shared logger (`@nilecaer/logger`) for structured JSON logging.

### B. Distributed Systems Patterns
- **Transactional Outbox**: Ensure any state modifications that require event emission write to an `outbox` table in the same transaction.
- **Idempotency**: All endpoint mutations (POST/PUT/DELETE) and Kafka consumer handlers must be idempotent.
- **Saga Orchestration**: Follow the exact saga path defined in the SRS:
  `PENDING` -> `Inventory.Reserve` -> `RESERVED` -> `Payment.Charge` -> `PAID` -> `Inventory.Commit` -> `CONFIRMED` -> `COMPLETED`.

---

## 3. Directory Layout

```
.
├── apps/                 # Express Microservices
├── packages/             # Shared Libraries & Configs
├── docs/                 # Architecture, SRS, and ADRs
└── .agents/              # Agent Customizations (this folder)
```
