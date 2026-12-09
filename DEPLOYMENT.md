# MenuCloud production deployment on AWS EC2

This deployment runs the frontend, Nginx gateway, auth, restaurant, menu, and PostgreSQL containers on one EC2 host. Only Nginx publishes a host port. The application services and database communicate over the private Docker Compose network.

## AWS prerequisites

1. Create an EC2 instance with Docker Engine and Docker Compose v2 installed.
2. Attach an IAM instance role to the EC2 instance. Do not add AWS access keys to the repository, the image build, or the Compose file.
3. Create an S3 bucket with Block Public Access enabled. Keep Object Ownership set to bucket-owner enforced. The menu service uses its authenticated/application route to deliver objects, so the bucket does not need public-read access.
4. Grant the EC2 role access to the menu object prefix. The minimum actions are `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`, and `s3:ListBucket` restricted to the bucket/prefix used by this deployment. `HeadObject` is covered by `s3:GetObject`; S3 copy also needs read access to the source and write access to the destination.
5. Allow inbound TCP 80 (and TCP 443 if TLS is terminated on this host or an upstream load balancer). Do not allow inbound access to PostgreSQL or the application service ports.

## Configure the host

Clone the repository into a deployment directory, then create the runtime environment file without overwriting an existing one:

```bash
test -e .env || cp .env.example .env
chmod 600 .env
```

Edit `.env` on the EC2 host. It is ignored by Git and excluded from Docker build contexts. At minimum, set strong unique values for the secrets and production values for the database and S3 settings:

```dotenv
DATABASE_URL=postgresql://menucloud_app:REPLACE_WITH_STRONG_PASSWORD@postgres:5432/menucloud
POSTGRES_DB=menucloud
POSTGRES_USER=menucloud_app
POSTGRES_PASSWORD=REPLACE_WITH_THE_SAME_STRONG_PASSWORD

JWT_SECRET=REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS
INTERNAL_SERVICE_TOKEN=REPLACE_WITH_AT_LEAST_32_RANDOM_CHARACTERS
JWT_EXPIRES_IN=1h
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=REPLACE_WITH_A_STRONG_INITIAL_PASSWORD

CORS_ORIGIN=https://menu.example.com
STORAGE_DRIVER=s3
S3_BUCKET=your-private-menu-bucket
AWS_REGION=us-east-1
MENU_PUBLIC_BASE_URL=/uploads
MAX_MENU_UPLOAD_BYTES=10485760
```

The Compose file supplies the internal service URLs (`http://menu:3003` and `http://restaurant:3002`) and production ports. Do not set `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, or similar credentials; the AWS SDK obtains credentials from the EC2 instance role.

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

The site is available through Nginx on port 80. The frontend uses `/api` by default, so browser requests remain same-origin. Nginx routes `/api/auth/*` to `auth`, restaurant APIs to `restaurant`, menu APIs and `/uploads/*` to `menu`, and all other paths to the frontend container.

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

Use an external TLS terminator such as an Application Load Balancer, or add a separately managed certificate/reverse proxy in front of this gateway. Keep the Docker host port exposure limited to the gateway. Back up the PostgreSQL volume and configure S3 versioning/lifecycle policies according to the retention requirements before production use.

## Stop and rollback

```bash
docker compose down
```

`docker compose down` preserves the named PostgreSQL volume. Do not use `docker compose down -v` unless the database volume is intentionally being destroyed. To roll back, check out the desired application revision and run `docker compose up -d --build`; Prisma migrations should be backward-compatible with the selected application revision.

