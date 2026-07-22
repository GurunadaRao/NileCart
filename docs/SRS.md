
# Software Requirements Specification (SRS)

## Distributed E-Commerce Platform

---

## Table of Contents

1. Introduction
2. Overall Description
3. System Features
4. External Interface Requirements
5. Non-Functional Requirements
6. Architectural Constraints
7. Documentation Requirements
8. Appendices

---

## 1. Introduction

### 1.1 Purpose

This document specifies the requirements for a distributed e-commerce platform designed as a resume project to demonstrate distributed systems expertise. The system implements a subset of Amazon's core functionality with emphasis on distributed transaction handling, polyglot persistence, and operational resilience.

### 1.2 Scope

The platform provides:

- Product catalog with search capabilities
- Shopping cart management
- Checkout workflow with distributed saga orchestration
- Inventory management with oversell prevention
- Payment processing (mock integration)
- Order management and notification

### 1.3 Definitions, Acronyms, and Abbreviations

- **Saga**: Distributed transaction pattern with compensating actions
- **CQRS**: Command Query Responsibility Segregation
- **OTel**: OpenTelemetry
- **DLQ**: Dead Letter Queue
- **ADR**: Architecture Decision Record
- **RED**: Rate, Errors, Duration (metrics)
- **SLO**: Service Level Objective

### 1.4 Deliberately Out of Scope

| Feature                  | Reason for Exclusion                               |
| ------------------------ | -------------------------------------------------- |
| User reviews/ratings     | No distributed systems learning value              |
| Recommendations          | ML/algorithmic complexity, not distributed systems |
| Prime Video/Media        | Separate domain, not core e-commerce               |
| Seller onboarding UI     | UI complexity without backend depth                |
| Returns processing       | Edge case, not core transaction flow               |
| A+ Content Management    | Content management, no distributed systems value   |
| Multi-vendor marketplace | Adds complexity without new patterns               |
| Wishlists                | Simple CRUD, minimal distributed systems learning  |

---

## 2. Overall Description

### 2.1 Product Perspective

The system is composed of seven microservices, each with its own datastore, communicating via synchronous HTTP and asynchronous Kafka events.

```
┌─────────────────────────────────────────────────────────────────┐
│                         API Gateway                            │
│                    (Nginx/Kong + JWT Auth)                     │
└───────────────┬─────────────────────────────────────────┬──────┘
                │                                         │
                ▼                                         ▼
┌───────────────────────────────┐     ┌─────────────────────────────────┐
│      Identity Service         │     │       Frontend (React)          │
│    PostgreSQL + Redis         │     │  Product Listing / Detail       │
└───────────────────────────────┘     │  Cart / Checkout / Order Status │
                                      └─────────────────────────────────┘
                │                                         │
                │                                         │
┌───────────────┴─────────────────────────────────────────┴──────┐
│                                                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐         │
│  │   Catalog    │  │    Cart      │  │   Order      │         │
│  │ PostgreSQL   │  │    Redis     │  │  PostgreSQL  │         │
│  │ Elasticsearch│  └──────────────┘  │              │         │
│  └──────────────┘                    └──────────────┘         │
│                                                                 │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐         │
│  │  Inventory   │  │   Payment    │  │ Notification │         │
│  │ PostgreSQL   │  │  PostgreSQL  │  │  MongoDB/    │         │
│  │  + Redis     │  └──────────────┘  │  Cassandra   │         │
│  └──────────────┘                     └──────────────┘         │
│                                                                 │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                    ┌──────────▼──────────┐
                    │       Kafka         │
                    │  (Event Backbone)   │
                    └─────────────────────┘
```

### 2.2 User Characteristics

| User Type     | Description                                          | Technical Level |
| ------------- | ---------------------------------------------------- | --------------- |
| Customer      | Browses products, manages cart, places orders        | Low             |
| Administrator | Monitors system health, manages DLQ, reviews metrics | High            |
| Developer     | Deploys, debugs, extends the system                  | Expert          |

### 2.3 Operating Environment

- **Development**: Docker Compose on local machine
- **Production**: Kubernetes (k3s on VM or cloud-managed)
- **CI/CD**: GitHub Actions
- **Monitoring**: Prometheus, Grafana, Jaeger, Loki/ELK

---

## 3. System Features

### 3.1 Service Architecture

#### 3.1.1 Service Matrix

| Service      | Responsibility                          | Datastore                                 | Justification                            |
| ------------ | --------------------------------------- | ----------------------------------------- | ---------------------------------------- |
| Identity     | Auth, JWT, sessions, token revocation   | PostgreSQL (users) + Redis (sessions)     | ACID for user data, fast session access  |
| Catalog      | Products, variants, categories, pricing | PostgreSQL (write) + Elasticsearch (read) | Normalized truth, denormalized search    |
| Inventory    | Stock levels, reservations              | PostgreSQL + Redis                        | Strong consistency, hot-SKU counters     |
| Cart         | Ephemeral cart state                    | Redis (TTL)                               | High write churn, tolerable loss         |
| Order        | Order lifecycle, saga orchestration     | PostgreSQL                                | ACID + outbox table required             |
| Payment      | Payment intents, idempotent charges     | PostgreSQL                                | Money needs transactions and audit trail |
| Notification | Email/SMS fanout                        | MongoDB/Cassandra                         | Append-heavy, schema-flexible            |

### 3.2 Functional Requirements

#### 3.2.1 Identity Service

**FR-ID-001**: User registration with email/password
**FR-ID-002**: User login with JWT and refresh token issuance
**FR-ID-003**: Token refresh mechanism
**FR-ID-004**: Session management with Redis TTL
**FR-ID-005**: Token revocation on logout
**FR-ID-006**: Password reset workflow
**FR-ID-007**: Role-based access control (customer, admin)

#### 3.2.2 Catalog Service

**FR-CAT-001**: Product CRUD operations (admin only)
**FR-CAT-002**: Product variant management (size, color, etc.)
**FR-CAT-003**: Category tree management
**FR-CAT-004**: Pricing management with promotional pricing
**FR-CAT-005**: Full-text search via Elasticsearch
**FR-CAT-006**: Faceted search (category, price range, attributes)
**FR-CAT-007**: Cursor-based pagination for product listings
**FR-CAT-008**: CQRS: writes to PostgreSQL, reads from Elasticsearch
**FR-CAT-009**: Event-driven synchronization via Outbox + Kafka
**FR-CAT-010**: Search reindexing with zero downtime (index aliases)
**FR-CAT-011**: Price validation during checkout (read from source of truth)

#### 3.2.3 Cart Service

**FR-CRT-001**: Add item to cart
**FR-CRT-002**: Update item quantity
**FR-CRT-003**: Remove item from cart
**FR-CRT-004**: Retrieve cart contents
**FR-CRT-005**: Clear cart on checkout completion
**FR-CRT-006**: Cart TTL with automatic expiry (e.g., 30 days)
**FR-CRT-007**: Cart merging on user login (guest → authenticated)
**FR-CRT-008**: Validation against current inventory (soft check)

#### 3.2.4 Inventory Service

**FR-INV-001**: Stock level management per SKU
**FR-INV-002**: Two-phase reservation model:

- Reserve: Atomic decrement of available, create reservation with TTL
- Commit: Convert reservation to actual decrement
- Release: Return stock on failure/timeout
  **FR-INV-003**: Optimistic concurrency control (version column)
  **FR-INV-004**: Redis hot-SKU gate for flash sale scenarios
  **FR-INV-005**: Reservation expiry sweeper (15-minute TTL)
  **FR-INV-006**: Inventory reconciliation job (Redis ↔ PostgreSQL)
  **FR-INV-007**: Oversell prevention with atomic operations
  **FR-INV-008**: Stock level audit trail

#### 3.2.5 Order Service

**FR-ORD-001**: Order creation with PENDING status
**FR-ORD-002**: Orchestration-based saga implementation
**FR-ORD-003**: Saga state machine persistence (PostgreSQL)
**FR-ORD-004**: Saga recovery job for stuck transactions
**FR-ORD-005**: Order status tracking (PENDING→RESERVED→PAID→CONFIRMED)
**FR-ORD-006**: Order status transitions with business rules
**FR-ORD-007**: Saga compensation execution on failure
**FR-ORD-008**: Idempotent order creation (idempotency key)
**FR-ORD-009**: Transactional outbox for event emission
**FR-ORD-010**: Order history/audit log

#### 3.2.6 Payment Service

**FR-PAY-001**: Payment intent creation
**FR-PAY-002**: Idempotent charge processing
**FR-PAY-003**: Payment status tracking
**FR-PAY-004**: Refund processing (compensation)
**FR-PAY-005**: Configurable failure/latency injection (for testing)
**FR-PAY-006**: Payment audit trail
**FR-PAY-007**: Provider mock with deterministic behavior

#### 3.2.7 Notification Service

**FR-NOT-001**: Order confirmation email/SMS
**FR-NOT-002**: Order status update notifications
**FR-NOT-003**: Payment confirmation notifications
**FR-NOT-004**: Template-based message generation
**FR-NOT-005**: Append-only storage of notification history
**FR-NOT-006**: Retry mechanism for failed deliveries

### 3.3 Distributed Transaction Requirements

#### 3.3.1 Checkout Saga

**FR-SAGA-001**: Orchestration-based saga spanning Cart→Inventory→Payment→Order→Notification
**FR-SAGA-002**: Each step must be idempotent
**FR-SAGA-003**: Each step must be retryable (exponential backoff + jitter)
**FR-SAGA-004**: Each forward step must have a defined compensating action
**FR-SAGA-005**: Compensations must be idempotent
**FR-SAGA-006**: Saga state machine:

```
PENDING → Inventory.Reserve
   ↓ (success)
RESERVED → Payment.Charge
   ↓ (success)
PAID → Inventory.Commit
   ↓ (success)
CONFIRMED → emit OrderConfirmed
   ↓ (success)
COMPLETED
```

**FR-SAGA-007**: Compensation paths:

```
Payment.Failure → Inventory.Release → Order.Failed → emit OrderFailed
Inventory.Failure → Order.Failed → emit OrderFailed
```

**FR-SAGA-008**: Persistent saga instance table:

```sql
saga_instances (
  id UUID PRIMARY KEY,
  order_id UUID,
  current_step VARCHAR,
  status VARCHAR,
  payload JSONB,
  created_at TIMESTAMP,
  updated_at TIMESTAMP,
  retry_count INT
)
```

**FR-SAGA-009**: Recovery job scans for timeout-stuck sagas (> 5 minutes)
**FR-SAGA-010**: Real-time order status via WebSocket/SSE

#### 3.3.2 Transactional Outbox

**FR-OUT-001**: Each service maintains an outbox table in the same DB as business writes
**FR-OUT-002**: Outbox table schema:

```sql
outbox (
  id UUID PRIMARY KEY,
  event_id UUID,
  event_type VARCHAR,
  aggregate_id UUID,
  payload JSONB,
  published BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP,
  published_at TIMESTAMP
)
```

**FR-OUT-003**: Relay poller reads unpublished rows and publishes to Kafka
**FR-OUT-004**: Option to use Debezium CDC for WAL-based publishing
**FR-OUT-005**: At-least-once delivery guarantee
**FR-OUT-006**: Consumer-side idempotency (dedupe on event_id)

### 3.4 Resilience Requirements

**FR-RES-001**: Circuit breakers on all outbound service calls
**FR-RES-002**: Bulkhead isolation (separate connection pools per dependency)
**FR-RES-003**: Timeouts with decreasing budgets along call chain
**FR-RES-004**: Rate limiting at API gateway (token bucket in Redis)
**FR-RES-005**: Graceful degradation on dependency failure
**FR-RES-006**: Dead Letter Queue with replay capability
**FR-RES-007**: Retry policies with exponential backoff + jitter
**FR-RES-008**: Health endpoints: `/health/live` and `/health/ready`

### 3.5 Observability Requirements

**FR-OBS-001**: OpenTelemetry distributed tracing
**FR-OBS-002**: Trace propagation through HTTP headers and Kafka headers
**FR-OBS-003**: Jaeger integration for trace visualization
**FR-OBS-004**: Prometheus metrics (RED: Rate, Errors, Duration)
**FR-OBS-005**: Business metrics: orders/sec, saga compensation rate, oversell count
**FR-OBS-006**: Structured JSON logging with correlationId
**FR-OBS-007**: Log shipping to Loki/ELK
**FR-OBS-008**: Grafana dashboards:

- Service health overview
- Checkout waterfall (Jaeger)
- SLO burn rate tracking
  **FR-OBS-009**: SLO definition: checkout p99 < 800ms, availability 99.9%

### 3.6 Admin/Operations Requirements

**FR-ADM-001**: Admin dashboard showing:

- Saga instance states and stuck sagas
- DLQ contents with replay button
- Circuit breaker states
- Inventory reconciliation status
  **FR-ADM-002**: Manual saga recovery/compensation trigger
  **FR-ADM-003**: DLQ replay with ability to filter by event type

### 3.7 Frontend Requirements

**FR-UI-001**: Product listing with search, facets, pagination
**FR-UI-002**: Product detail page
**FR-UI-003**: Shopping cart management
**FR-UI-004**: Checkout flow with order status via WebSocket/SSE
**FR-UI-005**: Order status visualization showing saga progression
**FR-UI-006**: Admin/ops dashboard

---

## 4. External Interface Requirements

### 4.1 API Specifications

#### 4.1.1 REST API Conventions

- JSON over HTTPS
- JWT Bearer token authentication
- Standard HTTP status codes
- Pagination via cursor-based approach:
  ```json
  {
    "data": [...],
    "next_cursor": "base64encoded",
    "has_more": true
  }
  ```

#### 4.1.2 Key Endpoints

**Identity Service**

```
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/refresh
POST   /api/auth/logout
POST   /api/auth/password-reset
GET    /api/auth/verify
```

**Catalog Service**

```
GET    /api/products
GET    /api/products/search?q={query}&facet={...}
GET    /api/products/:id
POST   /api/products          (admin)
PUT    /api/products/:id      (admin)
GET    /api/categories
GET    /api/categories/:id/products
```

**Cart Service**

```
GET    /api/cart
POST   /api/cart/items
PUT    /api/cart/items/:id
DELETE /api/cart/items/:id
DELETE /api/cart
```

**Order Service**

```
POST   /api/orders
GET    /api/orders/:id
GET    /api/orders
GET    /api/orders/:id/status   (WebSocket/SSE)
```

**Admin**

```
GET    /admin/sagas
POST   /admin/sagas/:id/compensate
GET    /admin/dlq
POST   /admin/dlq/replay
GET    /admin/circuit-breakers
GET    /admin/inventory/reconcile
```

### 4.2 Event Schema

**Event Types**

```
OrderCreated
OrderReserved
OrderPaid
OrderConfirmed
OrderFailed
InventoryReserved
InventoryReleased
InventoryCommitted
PaymentCharged
PaymentRefunded
StockUpdated
```

**Event Structure**

```json
{
  "event_id": "uuid",
  "event_type": "OrderCreated",
  "aggregate_id": "order-123",
  "version": 1,
  "timestamp": "2024-01-01T00:00:00Z",
  "traceparent": "00-...",
  "payload": {}
}
```

### 4.3 Health Endpoints

```
GET /health/live   → 200 if process is running
GET /health/ready  → 200 if dependencies are reachable
```

Response:

```json
{
  "status": "healthy",
  "checks": {
    "database": "ok",
    "redis": "ok",
    "kafka": "ok"
  },
  "timestamp": "2024-01-01T00:00:00Z"
}
```

---

## 5. Non-Functional Requirements

### 5.1 Performance

| Metric               | Target                |
| -------------------- | --------------------- |
| Catalog browse       | 5,000 RPS sustained   |
| Catalog p95 latency  | < 200ms               |
| Checkout throughput  | 500 RPS sustained     |
| Checkout p99 latency | < 800ms               |
| Search latency p95   | < 150ms               |
| Cart operations      | < 50ms                |
| Saga end-to-end      | < 500ms (normal path) |

### 5.2 Scalability

- Horizontal scaling for all services
- Ability to scale catalog reads via ES replication
- Inventory with Redis hot-SKU gate for flash sales
- Kafka partitions based on aggregate ID

### 5.3 Availability

- 99.9% availability target
- Graceful degradation on dependency failure
- No single point of failure in critical paths

### 5.4 Data Consistency

- Strong consistency for inventory operations
- Eventual consistency for search (acceptable 200ms lag)
- ACID for order and payment transactions
- Exactly-once effective delivery via outbox + idempotent consumers

### 5.5 Security

- JWT-based authentication
- Role-based authorization
- HTTPS-only in production
- Secrets via Kubernetes secrets or HashiCorp Vault
- Rate limiting per user and per IP

### 5.6 Testability

- Failure injection for all external dependencies
- Configurable latency injection
- Deterministic payment mock
- Property-based tests for inventory concurrency

### 5.7 Portability

- Docker containerization
- Kubernetes manifests (Helm chart)
- Single command local setup (`docker compose up`)

### 5.8 Maintainability

- Monorepo structure (pnpm workspaces/Nx)
- Shared libraries (logging, errors, tracing)
- ADR documentation for all major decisions
- Structured logging for debugging

### 5.9 Observability

- 100% of requests traced (sampling for high load)
- RED metrics exported to Prometheus
- Structured logs with correlation IDs
- Grafana dashboards with SLO tracking

---

## 6. Architectural Constraints

### 6.1 Technology Stack

| Layer       | Technology                  | Constraint                   |
| ----------- | --------------------------- | ---------------------------- |
| Backend     | Node.js (TypeScript)        | All services must be Node.js |
| Database    | PostgreSQL                  | All relational data          |
| Cache       | Redis                       | Session, cart, hot-SKU       |
| Search      | Elasticsearch               | Catalog search               |
| Messaging   | Apache Kafka                | Event backbone               |
| Monitoring  | Prometheus + Grafana        | Metrics                      |
| Tracing     | OpenTelemetry + Jaeger      | Distributed traces           |
| Logging     | Structured JSON → Loki/ELK | Log aggregation              |
| API Gateway | Nginx/Kong                  | Edge routing                 |
| Frontend    | React                       | UI framework                 |

### 6.2 Design Principles

- **Polyglot Persistence**: Each service owns its datastore
- **No Shared Databases**: Database-per-service pattern
- **Event-Driven**: Kafka for async communication
- **CQRS**: Separate read/write models
- **Saga Pattern**: Orchestration-based distributed transactions
- **Idempotency**: All mutations idempotent
- **Observability First**: Metrics, traces, logs from day one

### 6.3 Network Constraints

- Services communicate within a private network
- API gateway handles external traffic
- Kafka brokered within the cluster
- Internal services trust gateway-injected identity header

### 6.4 Data Consistency Constraints

- Outbox + Kafka for eventual consistency
- No distributed transactions (2PC)
- Compensating actions for failure scenarios
- Exactly-once effective delivery (at-least-once + idempotency)

### 6.5 Storage Constraints

- Each PostgreSQL instance: max 100GB
- Elasticsearch: max 50GB (catalog only)
- Redis: max 2GB (ephemeral data)
- Retention: orders 7 years, logs 30 days, traces 7 days

---

## 7. Documentation Requirements

### 7.1 Required Artifacts

#### 7.1.1 README (Public-facing)

- Architecture diagram
- Service tradeoff table
- Quickstart (`docker compose up`)
- Load test results with graphs
- Links to ADRs and demo video

#### 7.1.2 Architecture Decision Records (8-12)

Each ADR must include:

- Title and status (approved/deprecated)
- Context (problem statement)
- Options considered
- Decision (chosen approach)
- Consequences (tradeoffs, risks)

**Required ADR Topics:**

1. ADR-001: Polyglot Persistence Strategy
2. ADR-002: CQRS for Catalog
3. ADR-003: Saga Orchestration vs Choreography
4. ADR-004: Transactional Outbox Pattern
5. ADR-005: Inventory Concurrency Control
6. ADR-006: API Gateway and Security
7. ADR-007: Observability Stack
8. ADR-008: Deployment Strategy (K8s)
9. ADR-009: Frontend Architecture
10. ADR-010: Failure Recovery Strategy

#### 7.1.3 Failure Modes Document

For each service:

- What happens when it dies
- Blast radius
- Recovery procedure
- Monitoring alert configuration

#### 7.1.4 "What I'd Do Differently at 100x Scale"

- Sharding strategy
- Multi-region deployment
- Cell-based architecture
- CRDTs vs centralized inventory
- Event sourcing alternatives

### 7.2 Demo Video

- 5-minute walkthrough
- Checkout with Jaeger trace visualization
- Failure injection: kill payment mid-saga
- Compensation execution
- DLQ replay demonstration
- Load test results

---

## 8. Appendices

### 8.1 Build Roadmap (12-16 Weeks)

| Phase            | Weeks | Deliverables                                                       |
| ---------------- | ----- | ------------------------------------------------------------------ |
| Foundation       | 1-2   | Monorepo, shared libs, Docker Compose, CI, Identity service        |
| Catalog          | 3-4   | Postgres schema, ES integration, CQRS, Outbox, Kafka               |
| Cart + Inventory | 5-6   | Redis cart, reservation model, concurrency tests                   |
| Saga Core        | 7-9   | Order service, orchestrator, payment mock, compensations, recovery |
| Resilience       | 10-11 | Circuit breakers, bulkheads, timeouts, DLQ, replay tooling         |
| UI + Ops         | 12-13 | React frontend, admin dashboard, WebSocket status                  |
| Test + Polish    | 14-16 | Load testing, tuning, ADRs, README, demo video                     |

### 8.2 Load Test Scenarios

| Scenario        | Target                      | Metrics                                  |
| --------------- | --------------------------- | ---------------------------------------- |
| Catalog browse  | 5k RPS                      | p50/p95/p99 latency, cache hit ratio     |
| Flash sale      | 10k concurrent on 100 units | Oversells (must be 0), rejection latency |
| Checkout        | 500 RPS sustained           | Saga completion rate, p99 end-to-end     |
| Payment failure | During peak load            | Circuit breaker trip time, recovery time |
| Kafka failure   | Broker outage               | Consumer lag recovery, message loss      |

### 8.3 Infrastructure Requirements

| Component     | Development         | Production                 |
| ------------- | ------------------- | -------------------------- |
| Orchestration | Docker Compose      | Kubernetes (k3s)           |
| CI/CD         | GitHub Actions      | GitHub Actions             |
| Cloud         | Local               | Single VM (k3s) or EKS/GKE |
| Cost          | $0 | ~$50-100/month |                            |
| Secrets       | .env                | Kubernetes Secrets         |

### 8.4 Acceptance Criteria

**Core Functionality:**

- [ ] User can register and login
- [ ] User can browse/search products
- [ ] User can add/update/remove cart items
- [ ] User can complete checkout
- [ ] Order status updates in real-time

**Distributed Systems:**

- [ ] Saga orchestrates checkout across services
- [ ] Transactional outbox works for all events
- [ ] Inventory doesn't oversell under concurrency
- [ ] Circuit breakers prevent cascading failures
- [ ] Sagas recover from service failures
- [ ] DLQ captures and allows replay of failures

**Observability:**

- [ ] Jaeger traces show complete checkout path
- [ ] Prometheus metrics for all services
- [ ] Grafana dashboards configured
- [ ] Structured logging with correlation IDs

**Testing:**

- [ ] Load tests pass defined SLOs
- [ ] Failure injection tests pass
- [ ] Property-based tests for inventory

**Documentation:**

- [ ] 10+ ADRs documented
- [ ] Architecture diagram created
- [ ] Demo video recorded
- [ ] README complete

---

### 8.5 Resume Framing

**Project Title:** Distributed E-Commerce Platform

**Tech Stack:** Node.js, React, PostgreSQL, Redis, Kafka, Elasticsearch, Kubernetes, OpenTelemetry

**Description:**
Designed and built a 7-service distributed e-commerce platform with orchestrated saga transactions, polyglot persistence, and comprehensive observability. Implemented idempotent compensating transactions and transactional outbox for exactly-once effective delivery. Sustained 5k RPS catalog reads (p99 180ms) and 500 RPS checkouts with zero oversell under 10k-concurrent flash-sale load testing. Full OpenTelemetry tracing, Prometheus SLO dashboards, and automated DLQ replay.

**Key Achievements:**

- Implemented orchestration-based saga across 5 services with persistent state machine
- Built two-phase inventory reservation preventing oversell under high concurrency
- Designed CQRS catalog with Elasticsearch and PostgreSQL synchronization
- Created comprehensive observability stack (Jaeger, Prometheus, Grafana)
- Developed failure injection testing with circuit breaker demos

---

### 8.6 Interview Talking Points

**For each feature, be ready to discuss:**

1. Why this pattern instead of alternatives
2. What you sacrificed/compromised
3. What would break at 100x scale
4. How you'd fix it with more resources
5. What you learned from the tradeoffs

**Key Stories to Tell:**

1. The day inventory went negative in testing (and how you fixed it)
2. How you discovered the outbox pattern was needed (the failure you observed)
3. Debugging a saga that got stuck (and how recovery works)
4. The load test that broke everything (and what you optimized)

---

*End of Software Requirements Specification*
