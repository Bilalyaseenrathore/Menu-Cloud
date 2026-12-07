# MenuCloud Cloud Architecture

## Target AWS Topology

```text
Internet
   |
DNS -> EC2 (Nginx gateway + SPA assets + 3 service containers)
             |                  |
             | private DB      | private S3 access
             v                  v
       Amazon RDS            Amazon S3
    PostgreSQL/menucloud   private menu objects
             |
       CloudWatch
   logs, metrics, alarms
```

## Resource Plan

- **Amazon EC2:** Initial single-instance host for Docker Compose. Runs Nginx and the three business services; Nginx serves the frontend build. Configure a restricted security group, OS updates, disk monitoring, and a documented restart/deployment procedure.
- **Amazon RDS for PostgreSQL:** One managed database named `menucloud`, reachable only from the EC2 security group over the private network. Create service-scoped runtime roles and migration credentials. Enable encryption, automated backups, and deletion protection appropriate to the deployment.
- **Amazon S3:** Private bucket for menu image objects with public access blocked, encryption enabled, and least-privilege access limited to the menu service's EC2 role. Use opaque object keys and short-lived signed URLs for viewing.
- **Amazon CloudWatch:** Collect EC2/service logs and basic host/database metrics; alert on host health, disk pressure, elevated errors, and database storage/availability.
- **DNS and HTTPS:** Point the application hostname at the EC2 host and terminate HTTPS at Nginx using a managed certificate-renewal process. Redirect HTTP to HTTPS.

## Network and Access Controls

- Expose only required web ports to the internet; restrict SSH administration to trusted sources or an approved remote-management path.
- Keep RDS private and allow its database port only from the application security group.
- Give the EC2 workload an IAM role for narrowly scoped S3 and observability access; do not place long-lived AWS credentials in images or source files.
- Store database passwords and JWT signing material outside the repository and inject them at deployment time from an approved secure configuration store.
- Do not expose internal service endpoints or RDS directly to browsers.

## Deployment and Operations

1. Provision network, EC2, RDS, S3, IAM, DNS, and monitoring resources during Phase 4; none are provisioned in Phase 1.
2. Build the frontend and service images in CI or on a controlled build host; publish versioned images to a container registry and deploy with Compose.
3. Apply the three service-owned Prisma migrations before routing traffic to a release.
4. Use health checks and explicit service configuration. Keep uploads and database data outside ephemeral container filesystems.
5. Back up RDS automatically; define restore verification and S3 retention/lifecycle policy before production use.
6. Send structured logs to CloudWatch with request IDs and without passwords, JWTs, signed URLs, or other sensitive values.

## Cost and Availability Boundary

The initial single-EC2 design minimizes moving parts for a resource-constrained project but is a single point of failure and has limited horizontal scaling. RDS and S3 are managed services. High availability, load balancing, multi-AZ capacity, and autoscaling are future deployment decisions, not assumed completed infrastructure.
