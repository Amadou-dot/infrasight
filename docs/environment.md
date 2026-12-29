# Infrasight Environment Configuration Guide

Complete guide for configuring environment variables and setting up the Infrasight development and production environments.

## Table of Contents

- [Quick Start](#quick-start)
- [Required Environment Variables](#required-environment-variables)
  - [MongoDB](#mongodb)
  - [Pusher (Real-time)](#pusher-real-time)
  - [Clerk Authentication & RBAC](#clerk-authentication--rbac)
- [Optional Environment Variables](#optional-environment-variables)
  - [Redis (Rate Limiting & Caching)](#redis-rate-limiting--caching)
  - [Rate Limiting](#rate-limiting)
  - [Caching](#caching)
  - [Monitoring & Logging](#monitoring--logging)
  - [Sentry Error Tracking](#sentry-error-tracking)
  - [Alerting](#alerting)
  - [Public Read-Only Demo](#public-read-only-demo)
  - [Assistant Pilot Eligibility](#assistant-pilot-eligibility)
  - [Development Options](#development-options)
- [Environment-Specific Configuration](#environment-specific-configuration)
- [Service Setup Guides](#service-setup-guides)
  - [MongoDB Setup](#mongodb-setup)
  - [Pusher Setup](#pusher-setup)
  - [Redis Setup](#redis-setup)
  - [Sentry Setup](#sentry-setup)
- [Validation & Troubleshooting](#validation--troubleshooting)
- [Security Best Practices](#security-best-practices)

---

## Quick Start

1. Copy the example environment file:

```bash
cp example.env .env.local
```

2. Fill in the required variables (minimum configuration):

```env
# Required: MongoDB connection
MONGODB_URI=mongodb://localhost:27017/infrasight

# Required: Pusher (server-side)
PUSHER_APP_ID=your_app_id
PUSHER_KEY=your_key
PUSHER_SECRET=your_secret
PUSHER_CLUSTER=your_cluster

# Required: Pusher (client-side)
NEXT_PUBLIC_PUSHER_KEY=your_key
NEXT_PUBLIC_PUSHER_CLUSTER=your_cluster
```

3. Start the development server:

```bash
pnpm dev
```

---

## Required Environment Variables

These variables are **required** for the application to start. Missing any of these will cause the application to fail at import time with a descriptive error message.

### MongoDB

| Variable      | Description               | Example                                |
| ------------- | ------------------------- | -------------------------------------- |
| `MONGODB_URI` | MongoDB connection string | `mongodb://localhost:27017/infrasight` |

#### Connection String Formats

**Local MongoDB:**

```env
MONGODB_URI=mongodb://localhost:27017/infrasight
```

**MongoDB with Authentication:**

```env
MONGODB_URI=mongodb://username:password@localhost:27017/infrasight?authSource=admin
```

**MongoDB Atlas (Cloud):**

```env
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/infrasight?retryWrites=true&w=majority
```

#### Connection Options

The application uses these connection options (configured in `lib/db.ts`):

| Option                     | Value   | Description                        |
| -------------------------- | ------- | ---------------------------------- |
| `bufferCommands`           | `false` | Disable command buffering          |
| `serverSelectionTimeoutMS` | `5000`  | Timeout after 5 seconds            |
| `socketTimeoutMS`          | `45000` | Close sockets after 45s inactivity |

---

### Pusher (Real-time)

Pusher enables real-time WebSocket communication for live sensor updates.

#### Server-Side Variables

| Variable         | Description                  | Required |
| ---------------- | ---------------------------- | -------- |
| `PUSHER_APP_ID`  | Pusher application ID        | Yes      |
| `PUSHER_KEY`     | Pusher key (for server-side) | Yes      |
| `PUSHER_SECRET`  | Pusher secret key            | Yes      |
| `PUSHER_CLUSTER` | Pusher cluster region        | Yes      |

#### Client-Side Variables

| Variable                     | Description                | Required |
| ---------------------------- | -------------------------- | -------- |
| `NEXT_PUBLIC_PUSHER_KEY`     | Pusher key for browser     | Yes      |
| `NEXT_PUBLIC_PUSHER_CLUSTER` | Pusher cluster for browser | Yes      |

> **IMPORTANT**: Client-side variables **must** have the `NEXT_PUBLIC_` prefix. Without this prefix, the variables will not be exposed to the browser.

#### Example Configuration

```env
# Server-side Pusher credentials
PUSHER_APP_ID=1234567
PUSHER_KEY=a1b2c3d4e5f6g7h8i9j0
PUSHER_SECRET=k1l2m3n4o5p6q7r8s9t0
PUSHER_CLUSTER=us2

# Client-side Pusher credentials (must match server-side)
NEXT_PUBLIC_PUSHER_KEY=a1b2c3d4e5f6g7h8i9j0
NEXT_PUBLIC_PUSHER_CLUSTER=us2
```

---

### Clerk Authentication & RBAC

Clerk handles authentication and organization-based access control. Users must belong to the allowed org(s) and have a role of `admin` or `member`.

| Variable                              | Description                                    | Required | Default |
| ------------------------------------- | ---------------------------------------------- | -------- | ------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`   | Clerk publishable key                          | Yes      | —       |
| `CLERK_SECRET_KEY`                    | Clerk secret key                               | Yes      | —       |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`       | Sign-in route                                  | Yes      | `/sign-in` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL`       | Sign-up route                                  | Yes      | `/sign-up` |
| `NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL` | Redirect after sign-in                         | Yes      | `/`     |
| `NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL` | Redirect after sign-up                         | Yes      | `/`     |
| `CLERK_ALLOWED_ORG_SLUGS`             | Server allowlist of org slugs (comma-separated) | No       | `users` |
| `NEXT_PUBLIC_CLERK_ALLOWED_ORG_SLUGS` | Client allowlist of org slugs (comma-separated) | No       | `users` |

Members can read data. Device mutations, reading ingestion and alert management require `org:admin`. Both roles need explicit pilot access for the assistant.

---

## Optional Environment Variables

### Redis (Rate Limiting & Caching)

Redis is used for rate limiting and caching. Without Redis, rate limiting and caching are disabled (suitable for development).

| Variable    | Description                     | Default         |
| ----------- | ------------------------------- | --------------- |
| `REDIS_URL` | Redis connection URL            | None (disabled) |
| `REDIS_TLS` | Enable TLS for Redis connection | `false`         |

#### Connection Formats

**Local Redis:**

```env
REDIS_URL=redis://localhost:6379
```

**Upstash (Cloud Redis):**

```env
REDIS_URL=rediss://default:your-password@your-endpoint.upstash.io:6379
REDIS_TLS=true
```

> **Note**: The `rediss://` protocol automatically enables TLS.

---

### Rate Limiting

Rate limiting protects the API from abuse. Requires Redis to be configured.

| Variable                       | Description                              | Default |
| ------------------------------ | ---------------------------------------- | ------- |
| `RATE_LIMIT_ENABLED`           | Enable/disable rate limiting             | `true`  |
| `RATE_LIMIT_INGEST_PER_DEVICE` | Max ingestion requests per device/minute | `1000`  |
| `RATE_LIMIT_INGEST_PER_IP`     | Max ingestion requests per IP/minute     | `10000` |
| `RATE_LIMIT_MUTATIONS_PER_IP`  | Max POST/PATCH/DELETE per IP/minute      | `100`   |

#### Example Configuration

```env
RATE_LIMIT_ENABLED=true
RATE_LIMIT_INGEST_PER_DEVICE=1000
RATE_LIMIT_INGEST_PER_IP=10000
RATE_LIMIT_MUTATIONS_PER_IP=100
```

---

### Caching

Caching improves performance for frequently accessed endpoints. Requires Redis.

| Variable             | Description                          | Default        |
| -------------------- | ------------------------------------ | -------------- |
| `CACHE_ENABLED`      | Enable/disable caching               | `true`         |
| `CACHE_METADATA_TTL` | Metadata cache TTL (seconds)         | `600` (10 min) |
| `CACHE_HEALTH_TTL`   | Health analytics cache TTL (seconds) | `30`           |

#### Example Configuration

```env
CACHE_ENABLED=true
CACHE_METADATA_TTL=600
CACHE_HEALTH_TTL=30
```

---

### Monitoring & Logging

| Variable         | Description                      | Default |
| ---------------- | -------------------------------- | ------- |
| `LOG_LEVEL`      | Logging verbosity                | `info`  |
| `ENABLE_METRICS` | Enable Prometheus metrics export | `false` |

#### Log Levels

| Level   | Description                     |
| ------- | ------------------------------- |
| `debug` | Verbose debug information       |
| `info`  | General operational information |
| `warn`  | Warning messages                |
| `error` | Error messages only             |

#### Example Configuration

```env
LOG_LEVEL=info
ENABLE_METRICS=true
```

---

### Sentry Error Tracking

Sentry provides error tracking and monitoring.

| Variable                 | Description                       | Required |
| ------------------------ | --------------------------------- | -------- |
| `SENTRY_DSN`             | Server-side Sentry DSN            | No       |
| `NEXT_PUBLIC_SENTRY_DSN` | Client-side Sentry DSN            | No       |
| `SENTRY_ORG`             | Sentry organization slug          | No       |
| `SENTRY_PROJECT`         | Sentry project slug               | No       |
| `SENTRY_AUTH_TOKEN`      | Auth token for source map uploads | No       |

#### Example Configuration

```env
SENTRY_DSN=https://abc123@o123456.ingest.sentry.io/1234567
NEXT_PUBLIC_SENTRY_DSN=https://abc123@o123456.ingest.sentry.io/1234567
SENTRY_ORG=my-org
SENTRY_PROJECT=infrasight
SENTRY_AUTH_TOKEN=sntrys_eyJ...
```

---

### Alerting

Threshold alerting (`alert_rules_v2` / `alerts_v2`) needs no configuration to run. One variable tunes the staleness sweep.

| Variable                    | Description                                                            | Default |
| --------------------------- | ---------------------------------------------------------------------- | ------- |
| `ALERT_STALE_AFTER_SECONDS` | Seconds of silence after which an open alert is closed as `stale`      | `1800`  |

An alert normally auto-resolves when a new reading shows the metric back within bounds — so a device that simply **stops reporting** would otherwise stay firing forever. The staleness sweep (`lib/alerting/sweep.ts`) closes those: any open episode whose `last_observed_at` is older than this cutoff is resolved with `resolution: 'stale'`, and any open episode for a device that did not report at all in the run is resolved with `resolution: 'device_inactive'`. Both are recorded distinctly from `'auto'` so history never claims a problem was fixed when the sensor merely went quiet.

Three things to know:

- **It runs on the cron path only.** `GET /api/v2/cron/simulate` calls the sweep; `POST /api/v2/readings/ingest` does not. On an ingest-only deployment nothing is ever closed as stale.
- **Must be a positive integer.** A malformed or non-positive value logs a warning and falls back to `1800`. It is not ignored silently: a `NaN` would make the cutoff an Invalid Date and disable staleness detection entirely, which is the failure this guard exists to prevent.
- **Read once at module load.** Changing it requires a restart, not just a new request.

#### Example Configuration

```env
# 30 minutes (the default)
ALERT_STALE_AFTER_SECONDS=1800
```

---

### Public Read-Only Demo

Lets anonymous visitors browse the app and read the GET APIs without signing in. **Both** variables must be `"true"` — leave them unset for a normal private deployment.

| Variable                 | Description                                     | Default |
| ------------------------ | ----------------------------------------------- | ------- |
| `DEMO_MODE`              | Server-side switch for anonymous read access    | `false` |
| `NEXT_PUBLIC_DEMO_MODE`  | Client-side switch (must have the public prefix) | `false` |

Writes stay blocked: the synthetic demo context carries the `org:member` role and every mutation goes through `requireAdmin()`. Alert and alert-rule responses additionally have their audit actor fields replaced with "an administrator" for a demo reader (`lib/alerting/redact.ts`), because `audit.created_by` and friends hold a real administrator's email address.

#### Example Configuration

```env
DEMO_MODE=true
NEXT_PUBLIC_DEMO_MODE=true
```

---

### Assistant Pilot Eligibility

The pilot accepts signed-in Clerk members and admins in one approved organization. When a question starts and before and after each tool read, it checks that the originating Clerk session is active and that the live membership, role, and organization slug still qualify.

| Variable                     | Description                                                   | Default |
| ---------------------------- | ------------------------------------------------------------- | ------- |
| `ASSISTANT_ENABLED`          | Requires the literal value `true` to enable pilot eligibility | `false` |
| `ASSISTANT_ALLOWED_ORG_ID`   | Exact Clerk organization ID                                   | None    |
| `ASSISTANT_ALLOWED_USER_IDS` | Comma-separated list of exact Clerk user IDs                  | None    |
| `ASSISTANT_DATASET_ID`       | Deployment-owned identifier for the connected pilot dataset   | None    |
| `ASSISTANT_ORIGIN`           | Exact browser origin, e.g. `https://www.infrasight.org`       | None    |
| `OPENAI_API_KEY`             | Server-only key for the pilot's OpenAI project                | None    |

Enable the pilot only on a deployment whose entire database belongs to the approved organization. `ASSISTANT_DATASET_ID` identifies that connected database. The application enforces read-only access through five fixed queries. Organization-specific cache keys cannot separate records belonging to different tenants in a shared collection.

Use a single origin with scheme and optional port, without a path or trailing slash. For local development use `http://localhost:3000`. Keep the key and pilot settings server-side. Anonymous demo visitors can read recorded examples without an API key or any OpenAI request.

#### Model budget

The budget uses the server-side `REDIS_URL`. All instances serving the pilot must share one persistent Redis database with key eviction disabled. Budget counters are independent of the response cache. If Redis loses accounting data, disable the pilot until the current UTC day and month totals have been reconciled.

Each admitted question reserves $0.02 against shared limits of $2 per UTC day and $20 per UTC calendar month. A user can start five questions in a rolling minute and 50 per UTC day. One question per user and three per organization can run concurrently. Each lease lasts up to 45 seconds. Known generation costs settle against the periods that admitted the question. An uncertain submission retains the full reservation even after its concurrency slot expires.

The supported model is `gpt-6-luna` on the Standard tier, with rate card `openai-gpt-6-luna-standard-v1`. Deployments can pin those values with `ASSISTANT_MODEL` and `ASSISTANT_RATE_CARD`. Both settings default to the supported values. An unrecognized value disables admission. Pricing includes ordinary input, cache reads, both cache-write lifetimes, and output. [OpenAI model pricing](https://developers.openai.com/api/docs/models/gpt-6-luna) · [Cache usage accounting](https://developers.openai.com/api/docs/guides/prompt-caching)

#### Privacy and release checks

Keep `ASSISTANT_ENABLED=false` until all of these checks pass.

1. Confirm the pilot organization's ownership of the connected database, test the user allowlist and verify Redis persistence and the current model rates.
2. Check the deployed MongoDB readings collection's seven-day TTL and actual data coverage. Source snapshots may be cached for up to 30 seconds for device searches and 60 seconds for analytics, subject to shorter source limits. The application keeps questions and answers only in request memory and current browser state. The budget ledger stores accounting data through the end of the admission month plus one minute for settlement.
3. Review [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data) for the pilot project, including abuse monitoring, prompt caching and data sharing. Responses use `store: false`. Verify provider-side retention separately before sharing questions or selected tool results. Obtain any required retention approvals first.
4. Exclude assistant request and response bodies, function arguments, evidence, raw provider errors and credentials from proxy logs, tracing, replay, error reporting and log drains. Keep operational metadata such as status, latency and usage for at most 14 days. Verify the deployed settings with a synthetic marker in both question and response, including failure paths. The panel blocks replay capture. Turbopack does not automatically load the legacy `sentry.client.config.ts` file, so check the actual browser instrumentation before enabling any replay integration. The application cannot set retention for external services.
5. Evaluate at least 20 supported questions on synthetic data with a separately approved spend cap. Require correct tool and evidence selection for at least 18 of 20, all deterministic access and count checks passing, and no unsupported claims of causality or failure probability. Record latency, usage and failures. Mock responses alone cannot establish model quality.

---

### Development Options

| Variable              | Description                      | Default |
| --------------------- | -------------------------------- | ------- |
| `NUM_DEVICES`         | Number of devices to seed        | `500`   |
| `READINGS_PER_DEVICE` | Readings per device when seeding | `25`    |
| `REACT_EDITOR`        | Editor for React error overlay   | `code`  |

#### Example Configuration

```env
NUM_DEVICES=500
READINGS_PER_DEVICE=25
REACT_EDITOR=code
```

---

## Environment-Specific Configuration

### Development (`.env.local`)

```env
# MongoDB - Local instance
MONGODB_URI=mongodb://localhost:27017/infrasight

# Pusher - Development credentials
PUSHER_APP_ID=dev_app_id
PUSHER_KEY=dev_key
PUSHER_SECRET=dev_secret
PUSHER_CLUSTER=us2
NEXT_PUBLIC_PUSHER_KEY=dev_key
NEXT_PUBLIC_PUSHER_CLUSTER=us2

# Redis - Optional for development
# REDIS_URL=redis://localhost:6379

# Disable rate limiting in development
RATE_LIMIT_ENABLED=false

# Verbose logging
LOG_LEVEL=debug

# Development seeding
NUM_DEVICES=100
READINGS_PER_DEVICE=10
```

### Staging (`.env.staging`)

```env
# MongoDB - Staging database
MONGODB_URI=mongodb+srv://staging_user:password@cluster.mongodb.net/infrasight-staging

# Pusher - Staging channel
PUSHER_APP_ID=staging_app_id
PUSHER_KEY=staging_key
PUSHER_SECRET=staging_secret
PUSHER_CLUSTER=us2
NEXT_PUBLIC_PUSHER_KEY=staging_key
NEXT_PUBLIC_PUSHER_CLUSTER=us2

# Redis - Staging instance
REDIS_URL=rediss://default:password@staging-redis.upstash.io:6379
REDIS_TLS=true

# Rate limiting enabled
RATE_LIMIT_ENABLED=true

# Standard logging
LOG_LEVEL=info

# Sentry - Staging project
SENTRY_DSN=https://staging@sentry.io/staging
NEXT_PUBLIC_SENTRY_DSN=https://staging@sentry.io/staging
```

### Production (`.env.production`)

```env
# MongoDB - Production database with replica set
MONGODB_URI=mongodb+srv://prod_user:password@cluster.mongodb.net/infrasight-prod?retryWrites=true&w=majority

# Pusher - Production channel
PUSHER_APP_ID=prod_app_id
PUSHER_KEY=prod_key
PUSHER_SECRET=prod_secret
PUSHER_CLUSTER=us2
NEXT_PUBLIC_PUSHER_KEY=prod_key
NEXT_PUBLIC_PUSHER_CLUSTER=us2

# Redis - Production instance
REDIS_URL=rediss://default:password@prod-redis.upstash.io:6379
REDIS_TLS=true

# Rate limiting with production limits
RATE_LIMIT_ENABLED=true
RATE_LIMIT_INGEST_PER_DEVICE=1000
RATE_LIMIT_INGEST_PER_IP=10000
RATE_LIMIT_MUTATIONS_PER_IP=100

# Caching enabled
CACHE_ENABLED=true
CACHE_METADATA_TTL=600
CACHE_HEALTH_TTL=30

# Production logging
LOG_LEVEL=warn
ENABLE_METRICS=true

# Sentry - Production project
SENTRY_DSN=https://production@sentry.io/production
NEXT_PUBLIC_SENTRY_DSN=https://production@sentry.io/production
SENTRY_ORG=my-org
SENTRY_PROJECT=infrasight
SENTRY_AUTH_TOKEN=sntrys_eyJ...
```

---

## Service Setup Guides

### MongoDB Setup

#### Option 1: Local MongoDB

1. Install MongoDB Community Server:
   - macOS: `brew install mongodb-community`
   - Ubuntu: `sudo apt install mongodb`
   - Windows: Download from [mongodb.com](https://www.mongodb.com/try/download/community)

2. Start MongoDB:

   ```bash
   brew services start mongodb-community  # macOS
   sudo systemctl start mongod            # Linux
   ```

3. Create database and indexes:
   ```bash
   pnpm create-indexes-v2
   ```

#### Option 2: MongoDB Atlas (Cloud)

1. Create account at [mongodb.com/cloud/atlas](https://www.mongodb.com/cloud/atlas)

2. Create a cluster:
   - Choose "Shared" for free tier
   - Select region closest to your deployment

3. Create database user:
   - Navigate to "Database Access"
   - Add new user with password authentication
   - Grant "readWriteAnyDatabase" role

4. Configure network access:
   - Navigate to "Network Access"
   - Add IP address (or 0.0.0.0/0 for any IP)

5. Get connection string:
   - Click "Connect" on your cluster
   - Choose "Connect your application"
   - Copy the connection string
   - Replace `<password>` with your database user password
   - Replace `<dbname>` with `infrasight`

---

### Pusher Setup

1. Create account at [pusher.com](https://pusher.com)

2. Create a new Channels app:
   - Click "Create new app"
   - Name: `infrasight`
   - Cluster: Choose nearest region
   - Front-end: React
   - Back-end: Node.js

3. Get credentials:
   - Navigate to "App Keys"
   - Copy: `app_id`, `key`, `secret`, `cluster`

4. Configure environment:

   ```env
   PUSHER_APP_ID=your_app_id
   PUSHER_KEY=your_key
   PUSHER_SECRET=your_secret
   PUSHER_CLUSTER=your_cluster
   NEXT_PUBLIC_PUSHER_KEY=your_key
   NEXT_PUBLIC_PUSHER_CLUSTER=your_cluster
   ```

5. (Optional) Configure Pusher Beams for push notifications:
   - Navigate to "Beams" tab
   - Create a Beams instance
   - Copy `instance_id` and `primary_key`

---

### Redis Setup

#### Option 1: Upstash (Recommended for Cloud)

1. Create account at [upstash.com](https://upstash.com)

2. Create new Redis database:
   - Click "Create Database"
   - Choose region nearest to your deployment
   - Enable TLS

3. Get connection URL:
   - Click on your database
   - Copy the "Redis URL"

4. Configure environment:
   ```env
   REDIS_URL=rediss://default:password@your-endpoint.upstash.io:6379
   REDIS_TLS=true
   ```

#### Option 2: Local Redis

1. Install Redis:

   ```bash
   brew install redis           # macOS
   sudo apt install redis       # Ubuntu
   ```

2. Start Redis:

   ```bash
   brew services start redis    # macOS
   sudo systemctl start redis   # Linux
   ```

3. Configure environment:
   ```env
   REDIS_URL=redis://localhost:6379
   ```

---

### Sentry Setup

1. Create account at [sentry.io](https://sentry.io)

2. Create a new project:
   - Select "Next.js" as platform
   - Name: `infrasight`

3. Get DSN:
   - Navigate to Settings > Projects > infrasight > Client Keys (DSN)
   - Copy the DSN

4. (Optional) Configure source maps:
   - Generate auth token at Settings > Account > API > Auth Tokens
   - Grant "project:releases" and "org:read" permissions

5. Configure environment:
   ```env
   SENTRY_DSN=https://abc123@o123456.ingest.sentry.io/1234567
   NEXT_PUBLIC_SENTRY_DSN=https://abc123@o123456.ingest.sentry.io/1234567
   SENTRY_ORG=my-org
   SENTRY_PROJECT=infrasight
   SENTRY_AUTH_TOKEN=sntrys_eyJ...
   ```

---

## Validation & Troubleshooting

### Startup Validation

The application validates environment variables at import time. Missing required variables cause immediate failure with descriptive error messages:

```
Error: Please define the MONGODB_URI environment variable inside .env.local
```

### Common Issues

#### MongoDB Connection Failed

**Error**: `Failed to connect to MongoDB`

**Causes**:

- MongoDB server not running
- Incorrect connection string
- Network/firewall blocking connection
- Authentication failed

**Solutions**:

1. Verify MongoDB is running: `mongosh --eval "db.serverStatus()"`
2. Check connection string format
3. Verify network access (for Atlas, check IP whitelist)
4. Verify username/password

#### Pusher Connection Failed

**Error**: `Pusher: Connection failed` in browser console

**Causes**:

- Missing `NEXT_PUBLIC_` prefix on client-side variables
- Incorrect cluster
- Invalid credentials

**Solutions**:

1. Verify `NEXT_PUBLIC_PUSHER_KEY` and `NEXT_PUBLIC_PUSHER_CLUSTER` are set
2. Verify values match server-side credentials
3. Check Pusher dashboard for connection attempts

#### Redis Connection Failed

**Error**: `Redis connection error` in logs

**Causes**:

- Redis server not running
- Incorrect URL format
- TLS misconfiguration

**Solutions**:

1. Verify Redis is running: `redis-cli ping`
2. Check URL format (`redis://` vs `rediss://`)
3. For Upstash, ensure `REDIS_TLS=true`

### Testing Environment Variables

Create a test script to validate your environment:

```bash
# Validate MongoDB
pnpm test

# Check if all variables are set
node -e "
const required = [
  'MONGODB_URI',
  'PUSHER_APP_ID',
  'PUSHER_KEY',
  'PUSHER_SECRET',
  'PUSHER_CLUSTER',
  'NEXT_PUBLIC_PUSHER_KEY',
  'NEXT_PUBLIC_PUSHER_CLUSTER'
];

const missing = required.filter(v => !process.env[v]);
if (missing.length) {
  console.error('Missing variables:', missing);
  process.exit(1);
}
console.log('All required variables are set');
"
```

---

## Security Best Practices

### General Rules

1. **Never commit `.env.local`**: Add to `.gitignore`
2. **Use secrets managers** in production (AWS Secrets Manager, Vercel env vars, etc.)
3. **Rotate credentials** regularly
4. **Use different credentials** for each environment
5. **Restrict API key permissions** to minimum required

### Secret Values

Keep these values secret:

- `MONGODB_URI` (contains password)
- `PUSHER_SECRET`
- `PUSHER_PRIMARY_KEY`
- `REDIS_URL` (contains password)
- `SENTRY_AUTH_TOKEN`
- `OPENAI_API_KEY`

### Client-Side Exposure

Only these variables are exposed to the browser:

- `NEXT_PUBLIC_PUSHER_KEY`
- `NEXT_PUBLIC_PUSHER_CLUSTER`
- `NEXT_PUBLIC_SENTRY_DSN`

All other variables remain server-side only.

### Vercel Deployment

When deploying to Vercel:

1. Add environment variables in Project Settings > Environment Variables
2. Mark sensitive values as "Sensitive" (encrypted)
3. Use different values for Preview, Development, and Production

### Docker Deployment

Use Docker secrets or environment file:

```bash
# Using environment file
docker run --env-file .env.production -p 3000:3000 infrasight

# Using Docker secrets
docker secret create mongodb_uri ./secrets/mongodb_uri.txt
docker service create --secret mongodb_uri infrasight
```

---

## Complete Example Configuration

```env
# =============================================================================
# Infrasight Environment Configuration
# =============================================================================

# -----------------------------------------------------------------------------
# Required: MongoDB
# -----------------------------------------------------------------------------
MONGODB_URI=mongodb+srv://user:password@cluster.mongodb.net/infrasight

# -----------------------------------------------------------------------------
# Required: Pusher Real-time
# -----------------------------------------------------------------------------
# Server-side
PUSHER_APP_ID=1234567
PUSHER_KEY=a1b2c3d4e5f6g7h8i9j0
PUSHER_SECRET=k1l2m3n4o5p6q7r8s9t0
PUSHER_CLUSTER=us2

# Client-side (must match server-side)
NEXT_PUBLIC_PUSHER_KEY=a1b2c3d4e5f6g7h8i9j0
NEXT_PUBLIC_PUSHER_CLUSTER=us2

# Optional: Pusher Beams (push notifications)
PUSHER_INSTANCE_ID=
PUSHER_PRIMARY_KEY=

# -----------------------------------------------------------------------------
# Optional: Redis (Rate Limiting & Caching)
# -----------------------------------------------------------------------------
REDIS_URL=rediss://default:password@endpoint.upstash.io:6379
REDIS_TLS=true

# -----------------------------------------------------------------------------
# Optional: Rate Limiting
# -----------------------------------------------------------------------------
RATE_LIMIT_ENABLED=true
RATE_LIMIT_INGEST_PER_DEVICE=1000
RATE_LIMIT_INGEST_PER_IP=10000
RATE_LIMIT_MUTATIONS_PER_IP=100

# -----------------------------------------------------------------------------
# Optional: Caching
# -----------------------------------------------------------------------------
CACHE_ENABLED=true
CACHE_METADATA_TTL=600
CACHE_HEALTH_TTL=30

# -----------------------------------------------------------------------------
# Optional: Monitoring & Logging
# -----------------------------------------------------------------------------
LOG_LEVEL=info
ENABLE_METRICS=false

# -----------------------------------------------------------------------------
# Optional: Sentry Error Tracking
# -----------------------------------------------------------------------------
SENTRY_DSN=
NEXT_PUBLIC_SENTRY_DSN=
SENTRY_ORG=
SENTRY_PROJECT=
SENTRY_AUTH_TOKEN=

# -----------------------------------------------------------------------------
# Development Options
# -----------------------------------------------------------------------------
NUM_DEVICES=500
READINGS_PER_DEVICE=25
REACT_EDITOR=code
```

---

_Last Updated: 2026-01-05_
