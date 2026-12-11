# Deployment architecture and operations

[繁體中文](deployment.zh-TW.md)

![Layerwise deployment component diagram with solid lines for current and dashed lines for proposed components](../visual/deployment/component-stack.png)

Read the diagram from entry through delivery and backend to data and external services. Each box is a component. Solid blue lines show current paths, a solid red line marks the backend model call, and dashed green lines show proposed components and paths.

**Now.** Vercel serves the static frontend and runs one Node.js read-plan Function. Browser 3D and the sample flows use no product database. Only Fast Route's real floor-plan parsing can call a model provider.

**Next.** Keep the static frontend, API and data independently deployable. The frontend uses DNS, TLS and a CDN at the edge. The API owns model calls, catalog and authorization. PostgreSQL stores catalog and project metadata, and object storage serves the approved images and 3D files.

- **Today.** GitHub → Vercel Git integration, the same delivery pattern as Music Taste Match. `main` builds production and `dev` builds a preview; other branches and pull requests are not deployed. [Build script](../../scripts/build-site.sh) · [Vercel config](../../vercel.json) · [Live prototype](https://interior-design-gules-pi.vercel.app/)
- **Start with free hosting.** Keep the existing Vercel deployment and serve the same `dist/` from Cloudflare for a static demo. See [Cloudflare Workers static assets](#cloudflare-workers-static-assets-while-vercel-is-paused) below. Requests for static files are free and unlimited, and a file can be up to 25 MiB. Real Fast Route parsing requires a separate API and usage budget. Vercel Hobby is for personal, non-commercial use and cannot connect directly to an organization-owned Git repository. [Workers static assets](https://developers.cloudflare.com/workers/static-assets/) · [Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [Vercel pricing](https://vercel.com/pricing) · [Git integration limits](https://vercel.com/docs/limits#git)

## Cloudflare Workers static assets (while Vercel is paused)

Vercel Hobby paused the production site after it went over the edge-request limit, so the same `dist/` is served by a Cloudflare Worker with static assets on the free plan (#217). [`wrangler.jsonc`](../../wrangler.jsonc) names the Worker `interior-design` (the live one, at `interior-design.<account subdomain>.workers.dev`) and serves `./dist`. No `api/` function runs there.

| Branch | What [the Cloudflare workflow](../../.github/workflows/cloudflare.yml) does |
| --- | --- |
| `main` | Builds and runs `wrangler deploy` (the live `*.workers.dev` site) |
| `dev` | Builds and runs `wrangler versions upload --preview-alias dev` (a preview; the live site is unchanged) |
| Other branches, pull requests | Nothing |

- **Secrets.** The workflow needs the repository secrets `CLOUDFLARE_API_TOKEN` (a token with Workers Scripts: Edit) and `CLOUDFLARE_ACCOUNT_ID`. Without both it builds and stops, so pushes do not fail before the secrets exist. Wrangler is not an app dependency. Its exact version and every package under it are locked in `deploy/cloudflare/package-lock.json`. The workflow installs them with `npm ci` in a step without secrets and deploys from that install, so the steps that hold the token resolve and install nothing.
- **Build.** `node scripts/seed-demo-catalog.mjs && V120_PUBLIC_DEFAULT=1 DESIGN_SERVICE=off sh scripts/build-site.sh`, on Node 22. This is the Vercel build command plus `DESIGN_SERVICE=off`.
- **Headers.** `build-site.sh` copies [`_headers`](../../deploy/cloudflare/_headers) into `dist/`. Cloudflare reads it and does not serve it. It sets the same headers as `vercel.json`, including the camera-only Permissions-Policy on `/capture/`. Change both files together.
- **Trailing slash.** `"html_handling": "auto-trailing-slash"` gives folders the trailing slash of `"trailingSlash": true`: `/capture` redirects to `/capture/` with the query kept, and files such as `/oak.js` keep their names. Differences: the redirect is 307 (Vercel uses 308), `/index.html` redirects to `/`, and `/style-studio/prototype/looks.html` redirects to `…/looks`. That last address keeps the page's relative scripts working; `force-trailing-slash` would send it to `…/looks/`, where `catalog.js` and `room3d.js` are 404s. An unknown path is a 404 on both (`"not_found_handling": "none"`).
- **No API.** With `DESIGN_SERVICE=off`, `build-site.sh` marks `index.html` with `data-design-service="off"`. With the mark, the site hides plan upload, the walk-around and the one-sentence entry. An upload button that is still on a later page says the file is not read. After a style is picked, the site opens the basic 3D layout in the browser. The sample plan, the basic layout, typed sizes and the estimate still work. The catalogue uses the bundled copy. Vercel and Fly builds do not set `DESIGN_SERVICE`, so they are unchanged.
- **Check locally.** Run the build command, then `npm ci --prefix deploy/cloudflare` and `deploy/cloudflare/node_modules/.bin/wrangler dev`, and open the printed address.

Regenerate the diagram with Graphviz on your PATH and `uvx --from diagrams==0.25.1 python docs/visual/deployment/render.py`. [Diagram source](../../docs/visual/deployment/render.py)

## Frontend build and runtime

The site uses HTML, CSS and native JavaScript modules. `sh scripts/build-site.sh` assembles HTML, JavaScript, styles, images and 3D assets into `dist/`. esbuild bundles the 3D retry entry, and Vercel serves the output as static files. [Build script](../../scripts/build-site.sh#L7-L16) · [3D retry bundle](../../scripts/bundle-room.mjs#L7-L20)

| Entry | What runs in the browser |
| --- | --- |
| [`/` · Quiet Oak](https://interior-design-gules-pi.vercel.app/) | Hash routes, demo uploads and estimates, and interactive Three.js/WebGL 3D. The main demo keeps its project state in memory. |
| [`/fast-route/` · Fast Route](https://interior-design-gules-pi.vercel.app/fast-route/) | Quick style selection, client-rendered 3D and browser-local progress. Floor-plan recognition uses the Function below. |
| [`/style-studio/prototype/` · Style Studio](https://interior-design-gules-pi.vercel.app/style-studio/prototype/) | Style exploration, browser-local settings and 3D preview. This entry loads Three.js from jsDelivr. |

The three production HTML entry points and `oak.js` matched the files built locally from the reference commit below.

## Backend and model invocation

1. **Packaging.** Vercel installs dependencies from the root `package.json`. The build script produces `dist/` for the frontend. In the same Vercel project, the root `api/read-plan.js` deploys separately as a Node.js Function and imports the OpenAI and Anthropic SDKs. The demo requires no separate backend package, container, database or GPU server. [Build script](../../scripts/build-site.sh) · [Dependencies](../../package.json) · [Vercel Node.js runtime](https://vercel.com/docs/functions/runtimes/node-js)
2. **Trigger.** Fast Route sends a floor-plan image or PDF from the browser to the same-origin `POST /api/read-plan`. The main Quiet Oak demo simulates floor-plan parsing and renders 3D and demo estimates in the browser. [Fast Route upload](../../prototype/fast-route/app.js#L382-L431) · [Quiet Oak upload](../../prototype/wireframe/oak.js#L353-L370)
3. **Invocation.** The Function reads server-side environment variables. With an OpenAI key it calls `responses.create`. If only the Anthropic key exists, it calls `beta.messages.stream` and waits for the final message. The Function sends the file and a structured-output schema to one provider, then returns rooms and dimensions as JSON. A failed OpenAI request does not trigger a Claude request. Failed parsing preserves existing rooms or uses the demo template for the initial attempt. Model usage is billed separately. [Model calls and routing](../../api/read-plan.js#L13-L67) · [Browser fallback](../../prototype/fast-route/app.js#L413-L425)

The production route returned HTTP 405 to a GET request, as designed. This verifies that the Function responds. Provider configuration and successful model invocation with a real file remain unverified. [Reference commit](https://github.com/Cathay-AI/interior-design/commit/034a1c42ea3dd1b8dd4e925a2ab2f0c79411b55f)

## Components and deliverables

| Component | Today | Future deliverable |
| --- | --- | --- |
| Domain, edge and load balancing | Vercel provides the default domain and managed ingress. The site homepage returned `x-vercel-cache: HIT`. | Registrar handles registration and renewal. DNS points to the TLS and CDN ingress. Keep managed routing with one origin. Add a load balancer, health checks and failover when multiple origins or regional resilience are needed. |
| Frontend and cache | The static `dist/` ships independently. Read-plan responses use `no-store`. | Long CDN caching for versioned public files, revalidation for HTML, and short CDN caching for public catalog GETs if freshness permits. Keep auth, private files and read-plan responses out of shared caches. Start with the CDN cache. |
| Backend API and LLM API | The same-origin Vercel Node.js Function handles `POST /api/read-plan` and calls the model from the server. | Deliver Node.js HTTP handlers, an OpenAPI contract and an environment-variable template. Keep model adapters on the server, with provider configuration, quotas and usage alerts. The Function is the first deployment form. |
| Auth | Demo flows have no account service. | Add a managed OIDC provider when login, cross-device progress or moderation is needed. Deliver callback and role configuration, with identity and access checks in the API. |
| DB and object storage | Sample data ships with the frontend. Some progress stays in the browser. | Deliver PostgreSQL schema, SQL migrations and a backup/restore procedure. For binary assets, deliver S3-compatible bucket configuration, permissions and an object manifest. |

Start with a free static demo. Add services and budget as sign-in, searchable assets, or real AI parsing become necessary. The optional load balancer is for multiple origins. [Vercel CDN](https://vercel.com/docs/cdn) · [Cache headers](https://vercel.com/docs/headers/cache-control-headers) · [Load-balancing components](https://developers.cloudflare.com/load-balancing/understand-basics/load-balancing-components/) · [OIDC](https://openid.net/specs/openid-connect-core-1_0.html)

## Cloud deployment choices

| Goal | Frontend | Backend and data | Main trade-off |
| --- | --- | --- | --- |
| Lowest-cost public demo | Cloudflare Pages Free or Workers Static Assets with the same `dist/` | Keep the existing Vercel Function for real parsing. The static demo uses sample data. | Move the demo first. To enable real parsing on the new site, add and verify same-origin routing for `/api/read-plan` before switching traffic. [Pages](https://developers.cloudflare.com/pages/) · [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/) |
| Fewest changes for a product pilot | Vercel Edge and existing static build | Vercel Functions, managed PostgreSQL such as Neon, and S3-compatible storage | Keep one deployment entry while making data independent. Check organizational plan eligibility and enable connection pooling for serverless access. [Vercel storage integrations](https://vercel.com/docs/marketplace-storage) |
| More control over runtime and networking | CloudFront + an S3 origin | Node.js container on ECS Fargate behind an ALB, RDS for PostgreSQL, S3 for material assets | Choose this when container runtime or private networking is required. Rehearse the additional routing, monitoring and backup operations before cutting over. [CloudFront origins](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/DownloadDistS3AndCustomOrigins.html) · [ECS load balancing](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-load-balancing.html) · [RDS PostgreSQL](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_PostgreSQL.html) |

The platforms above are migration candidates. Keep a stable public domain and API contract so each tier can move on its own.

## Migration options

1. **Frontend and API.** Republish the same `dist/` to another static host. Keep the Node.js handlers behind a Vercel request/response adapter. When moving compute, replace the adapter and preserve paths, response contracts and timeout tests.
2. **Data and identity.** Rehearse PostgreSQL backup/restore and verify row counts. Copy objects by key and compare the manifest. Map the OIDC `issuer` and `subject` to an internal user ID, and verify account mapping and sign-in before changing providers. Rehearse integrity checks, the write pause and rollback with your actual data volume. [PostgreSQL dump](https://www.postgresql.org/docs/current/app-pgdump.html) · [S3-compatible API](https://developers.cloudflare.com/r2/api/s3/api/)
3. **Traffic.** Verify HTTPS, sign-in, asset delivery and read-plan on a staging domain. Keep the custom domain and switch DNS or the managed ingress to the new origin. Rehearse rollback and keep the old origin until verification is complete.

## Future material library

1. **Frontend.** The browser calls `GET /api/materials` for filters and item metadata, then uses returned versioned URLs to load approved thumbnails, textures and GLB models directly from the CDN.
2. **Service.** Start with a catalog API in the existing Vercel project. It returns published items only. A publishing flow can stage uploads in private object storage, approve the asset and its license, then publish the approved version and its catalog record. The existing read-plan Function continues to handle model calls.
3. **Data.** Use PostgreSQL for searchable metadata such as ID, material category, style, dimensions, source, license, version, publish status and object key. Keep image and model files in S3-compatible object storage. Cloudflare R2 is one option. Use separate public and private buckets so staged files and customer floor plans stay outside the public catalog. [PostgreSQL indexes](https://www.postgresql.org/docs/current/indexes-intro.html) · [R2 public buckets](https://developers.cloudflare.com/r2/data-access/public-buckets/) · [R2 signed URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)

Keep the current demo assets in `dist/` until the catalog needs independent updates, search, or asset approval. The proposed API and storage are future work.

## Domain and DNS

1. **Prototype.** Use the current Vercel URL or the included `*.pages.dev` address for a Cloudflare static preview. Domain registration costs nothing at this stage.
2. **Public launch.** Reuse an organization-owned subdomain if one is available. For Cloudflare Pages, add the subdomain to the Pages project first, then point a DNS CNAME record to `<project>.pages.dev`. This can use the existing DNS provider. Using an apex domain such as `example.com` directly on Pages requires Cloudflare nameservers. For the full prototype on Vercel, add the domain to that project and use the DNS records it displays. [Cloudflare Pages custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/) · [Vercel custom domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain)
3. **New brand domain.** Cloudflare Registrar lists standard `.com` registration at **US$11.17 for the first year** and **US$11.17 for renewal** as of 2026-11-20. Confirm the chosen name, availability, final checkout price and renewal before purchasing. It uses Cloudflare nameservers. [Registrar pricing](https://pricing.registrar.cloudflare.com/?q=com) · [Registrar requirements](https://developers.cloudflare.com/registrar/get-started/register-domain/)

Before sharing the new address, verify HTTPS and the intended site entry points. Fast Route browser-saved progress is tied to the original site address, so a custom domain starts with separate browser storage.
