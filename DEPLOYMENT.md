# Kashmir Menu production deployment on AWS EC2

This deployment runs the frontend, Nginx gateway, auth, restaurant, menu, and PostgreSQL containers on one EC2 host. Only Nginx publishes a host port. The application services and database communicate over the private Docker Compose network. Put an HTTPS Application Load Balancer in front of Nginx for production; do not expose the HTTP gateway directly to the internet.

## AWS prerequisites

1. Create an EC2 instance with Docker Engine and Docker Compose v2 installed.
2. Attach an IAM instance role to the EC2 instance. Do not add AWS access keys to the repository, the image build, or the Compose file.
3. Create an S3 bucket with Block Public Access enabled. Keep Object Ownership set to bucket-owner enforced. The menu service uses its authenticated/application route to deliver objects, so the bucket does not need public-read access.
4. Grant the EC2 role access to the menu object prefix. The minimum actions are `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, and `s3:ListBucket` restricted to the bucket/prefix used by this deployment. `HeadObject` is covered by `s3:GetObject`; S3 copy also needs read access to the source and write access to the destination.
5. Configure an internet-facing Application Load Balancer with an ACM certificate: redirect its HTTP listener on port 80 to HTTPS port 443, and forward HTTPS traffic to the EC2 target group on port 80. Allow inbound TCP 80 on the EC2 security group only from the load balancer security group. Allow TCP 443 from clients on the load balancer security group. Do not allow inbound access to PostgreSQL or the application service ports.

## Configure the host

Clone the repository into a deployment directory, then create the runtime environment file without overwriting an existing one:

```bash
test -e .env || cp .env.example .env
chmod 600 .env
```

Edit `.env` on the EC2 host. It is ignored by Git and excluded from Docker build contexts. At minimum, set strong unique values for the secrets and production values for the database and S3 settings:

Generate a different secret for each value (`openssl rand -hex 32`); use the PostgreSQL password in both `DATABASE_URL` and `POSTGRES_PASSWORD`. The application rejects the `SET_ME` and `REPLACE_WITH...` placeholders. Never deploy with example values unchanged.

```dotenv
DATABASE_URL=postgresql://menucloud_app:SET_ME@postgres:5432/menucloud
POSTGRES_DB=menucloud
POSTGRES_USER=menucloud_app
POSTGRES_PASSWORD=SET_ME
HTTP_PORT=80

JWT_SECRET=SET_ME
INTERNAL_SERVICE_TOKEN=SET_ME
JWT_EXPIRES_IN=1h
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=SET_ME

CORS_ORIGIN=https://menu.example.com
TRUST_PROXY=2
STORAGE_DRIVER=s3
S3_BUCKET=your-private-menu-bucket
AWS_REGION=us-east-1
MENU_PUBLIC_BASE_URL=/uploads
MAX_MENU_UPLOAD_BYTES=10485760
MAX_CONCURRENT_MENU_UPLOADS=5
```

The Compose file supplies the internal service URLs (`http://menu:3003` and `http://restaurant:3002`). `HTTP_PORT` selects the host port for Nginx: it defaults to 8080 for local development and is set to 80 above for this deployment. `TRUST_PROXY=2` trusts the ALB and Nginx hops for the auth service's client-IP rate limit; use `1` if Nginx is the only proxy. Do not trust arbitrary forwarded addresses or use `*`. Menu uploads are memory-buffered, so `MAX_CONCURRENT_MENU_UPLOADS` bounds simultaneous upload memory use (default 5); tune it with measured instance capacity. Do not set `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, or similar credentials; the AWS SDK obtains credentials from the EC2 instance role.

## Validate and deploy

From the repository root:

```bash
docker compose config
docker compose build
docker compose up -d
docker compose ps
```

The first `up` runs each service's Prisma migrations after PostgreSQL is healthy. The application containers wait for their corresponding migration job and health check. To follow startup logs:

```bash
docker compose logs -f nginx auth restaurant menu
```

For a new database, create the initial platform administrator only if one does not already exist for `ADMIN_EMAIL`:

```bash
docker compose run --rm --no-deps auth-migrate npm run seed --workspace @menucloud/auth
```

The seed command verifies an existing account without changing it; it creates the account only when absent. Set a strong `ADMIN_PASSWORD` in `.env` before running it.

The site is available to users at `https://menu.example.com` through the ALB. The frontend uses `/api` by default, so browser requests remain same-origin. Nginx routes `/api/auth/*` to `auth`, menu APIs and `/uploads/*` to `menu`, all remaining `/api/*` endpoints (including plans and tenant APIs) to `restaurant`, and non-API paths to the frontend container.

All Compose services use the same default Compose network, where the service names (`postgres`, `auth`, `restaurant`, `menu`, and `frontend`) are DNS names. Nginx uses Docker's embedded DNS resolver so it can start before an upstream is resolvable and refreshes service addresses after container replacement. Its Compose health dependencies still order normal startup.

## Recover a failed Prisma migration

Do not delete or edit `_prisma_migrations`, drop schemas/tables, or reset the database to clear P3009. First make a database backup and inspect the failed migration and the objects it may have created. For the reported menu migration:

```bash
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "menucloud-before-menu-migration-$(date +%Y%m%d-%H%M%S).sql"
docker compose run --rm menu-migrate npx prisma migrate status --schema=services/menu/prisma/schema.prisma
docker compose exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
SELECT migration_name, started_at, finished_at, rolled_back_at, logs
FROM menu_schema._prisma_migrations
WHERE migration_name = '20261201120200_create_menu_schema';

SELECT to_regclass('menu_schema.menus') AS menus,
       to_regclass('menu_schema.menu_versions') AS menu_versions;
SQL
```

Only if inspection confirms the failed migration did not leave any of its tables or other migration objects behind, mark that attempt rolled back and retry it:

```bash
docker compose run --rm menu-migrate npx prisma migrate resolve --rolled-back 20261201120200_create_menu_schema --schema=services/menu/prisma/schema.prisma
docker compose run --rm menu-migrate npm run migrate --workspace @menucloud/menu
```

`migrate resolve --rolled-back` changes Prisma's migration ledger only; it does not remove database objects. If the failed migration left any objects, do not use that command blindly: reconcile the schema additively against the migration SQL, preserve existing data, and mark the migration applied only after verifying that all of its changes are present. Follow the same inspect-first process for failed migrations in the auth or restaurant schemas, using their corresponding `*-migrate` service and Prisma schema.

## Operations

```bash
# Check the gateway and container health
curl -f http://127.0.0.1/health
docker compose ps

# Apply newly committed Prisma migrations
docker compose up -d

# Restart application services after configuration changes
docker compose up -d --build auth restaurant menu frontend nginx

# Back up the PostgreSQL volume before maintenance
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" > menucloud.sql
```

Keep TLS termination at the ALB, redirect HTTP to HTTPS there, and keep the EC2 gateway port reachable only from the ALB security group. The gateway adds HSTS for HTTPS responses. Keep the Docker host port exposure limited to the gateway. Back up the PostgreSQL volume and configure S3 versioning/lifecycle policies according to the retention requirements before production use.

## Stop and rollback

```bash
docker compose down
```

`docker compose down` preserves the named PostgreSQL volume. Do not use `docker compose down -v` unless the database volume is intentionally being destroyed. To roll back, check out the desired application revision and run `docker compose up -d --build`; Prisma migrations should be backward-compatible with the selected application revision.

