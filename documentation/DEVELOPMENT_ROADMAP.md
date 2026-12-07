# MenuCloud Five-Phase Development Roadmap

The project is delivered in exactly these five phases. This roadmap records planned work; it does not claim that later phases are complete.

## Phase 1 — Planning, Architecture, Database Design, and Foundation

- Inspect the project folder and local development tooling.
- Finalize scope, functional/non-functional requirements, service boundaries, REST contracts, database schemas, AWS topology, and the complete roadmap.
- Record environment/database findings and create the requested planning documents only.
- Do not build application features, install dependencies, configure AWS, or create Docker containers.
- **Exit:** Planning baseline is documented and approved.

## Phase 2 — Backend Microservices, PostgreSQL, and API Gateway

- Establish the monorepo/service foundations and pinned minimal dependencies.
- Implement the authentication, restaurant management, and menu management services in Node.js, Express, and TypeScript.
- Add Prisma models and migrations for the three PostgreSQL schemas and enforce database constraints.
- Implement Zod validation, bcrypt/JWT authentication, service authorization, REST contracts, S3 integration boundaries, health checks, and Nginx routing.
- **Exit:** Services and migrations run locally; protected and public API workflows satisfy their contracts.

## Phase 3 — Responsive React Frontend and Digital Display

- Build the React/TypeScript/Vite dashboard using Tailwind CSS, React Router, Axios, and Lucide React.
- Implement authentication, restaurant and subscription management, menu upload/preview/history, and responsive feedback states.
- Implement the unique public display route, full-screen layout, eligibility/error states, and five-second menu polling.
- **Exit:** Admin and customer workflows operate against the backend APIs across desktop and mobile layouts.

## Phase 4 — Docker Integration and AWS Deployment

- Package the gateway and three services with lean Docker images and a minimal Compose deployment.
- Configure deployment-time secrets and service settings without committing credentials.
- Provision and connect EC2, private RDS PostgreSQL, S3, IAM, HTTPS/DNS, and CloudWatch.
- Apply migrations and deploy a versioned release; document rollback, backup, and recovery procedures.
- **Exit:** A deployed environment serves the application securely and can be operated using documented procedures.

## Phase 5 — Testing, Security, Bug Fixing, and Final Documentation

- Run unit, integration, API-contract, and end-to-end checks for authentication, tenant isolation, subscriptions, uploads, versions, polling, and display behavior.
- Verify validation, error/loading/empty states, accessibility, responsive layouts, and supported upload limits.
- Review dependency/configuration risks, authorization boundaries, secrets handling, object access, and operational logs.
- Fix release-blocking defects and finalize setup, API, deployment, backup, and troubleshooting documentation.
- **Exit:** Required acceptance checks pass, known limitations are recorded, and the final handoff is complete.
