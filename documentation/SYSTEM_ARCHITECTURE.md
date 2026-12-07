# MenuCloud System Architecture

## Overview

MenuCloud is a TypeScript monorepo with a React single-page application and three business microservices. An Nginx API gateway is the public entry point and serves the built frontend. The services use REST for synchronous communication and own separate PostgreSQL schemas.

```text
Administrator browser                 Customer display browser
          |                                      |
          +---------------- HTTPS ---------------+
                              |
                     Nginx API gateway
                 (SPA assets and /api routing)
                    /         |         \
                   /          |          \
             Auth service  Restaurant   Menu service
                            service         |   \
                              |             |    +---- S3 menu objects
                              +--- REST ----+          (private)
                              |
                    PostgreSQL / menucloud
             auth_schema | restaurant_schema | menu_schema
```

The menu service uses REST to check restaurant and subscription eligibility with the restaurant service. The gateway forwards the original request; it does not replace service-level authentication or authorization.

## Component Boundaries

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Axios, and Lucide React. Admin routes require a valid session; `/display/:slug` is public and polls for the current menu every five seconds.
- **Nginx API gateway:** TLS-terminated public routing, static SPA delivery, request size/rate limits, and routing to the three services. It contains no business or database logic.
- **Authentication service:** Administrator credentials, bcrypt verification, JWT issuance, and identity/session endpoints.
- **Restaurant management service:** Restaurant identity, slugs, lifecycle, subscription state, and eligibility decisions.
- **Menu management service:** Menu metadata and immutable versions, image/PDF/DOCX validation and storage, and public current-menu responses.
- **PostgreSQL:** One `menucloud` database with three logically isolated schemas. Each service owns and migrates its schema.
- **Menu file storage:** Development uses the menu service's local upload directory. Private Amazon S3 storage is planned for AWS deployment; AWS is not configured in the current development environment.

## Request and Trust Flows

1. The browser sends HTTPS requests to Nginx. Nginx serves the SPA or forwards `/api/...` to a business service.
2. The authentication service verifies submitted credentials and signs a time-limited JWT.
3. Admin API requests carry the JWT as a bearer token. Each receiving service validates it and applies authorization and tenant-scoped checks.
4. Restaurant and menu services communicate over private REST endpoints with bounded timeouts and service authentication. User JWTs are not treated as service credentials.
5. A menu upload is authorized against restaurant eligibility, content-validated, stored by the menu service, and recorded as a new menu version in `menu_schema`.
6. A public display request resolves the slug and checks restaurant/subscription eligibility through the restaurant service before returning current menu metadata and a file URL.
7. The display requests current menu state every five seconds and changes the rendered image only when its version changes.

## Data Ownership and Consistency

- Each service reads and writes only its owned PostgreSQL schema.
- Cross-service identities are UUID references with service-level REST validation; no database foreign key crosses a service boundary.
- Subscription eligibility is authoritative in the restaurant service. The menu service fails closed when it cannot verify eligibility.
- Version creation and metadata persistence must handle S3/database failures explicitly; orphaned objects are a cleanup concern for operations, not a reason to report a successful upload.
- PostgreSQL migrations are deployed in a controlled order before application rollout. No distributed transaction or asynchronous broker is required.

## Deployment Shape

The initial deployment target is one modest EC2 host running Docker Compose for the gateway and three stateless services. Nginx serves compiled frontend assets from its image, avoiding a separate long-running frontend container. RDS and S3 remain managed AWS services outside Compose. This is a cost- and resource-conscious initial shape, not a high-availability design; the single EC2 host is a documented availability limitation.
