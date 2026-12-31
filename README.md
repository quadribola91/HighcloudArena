# HighCloudInc Arena | MongoDB pilot

Express serves the browser app and API on one origin. This pilot starts with an empty WNGN community. No Supabase, Twilio, Resend, OpenAI or payment account is needed. Never deploy the old practice server with its unrestricted writes.

## Deploy from GitHub

1. Use a private repository under quadribola91. Upload this folder's contents at the repository root. Never upload .env or node_modules.
2. In MongoDB Atlas create a free cluster and an application database user with readWrite on arena only. Copy the Drivers connection URI and substitute the URL-encoded database password. Keep it private.
3. On Render choose New → Blueprint, connect this repository and review render.yaml. Confirm a single Free service. Enter MONGODB_URI, HIGHCLOUD_OWNER_PHONE (your number in +234 format) and HIGHCLOUD_OWNER_PASSWORD (a unique 20–128 character bootstrap password). Confirm the owner email before launch. Render generates the server signing key. Keep secrets in the service environment.
4. Add the Render service's outbound IP ranges to Atlas Network Access. Avoid opening the database to all addresses. Redeploy if the first start timed out. Verify /health returns database connected. The free service sleeps when idle and can take time to wake.
5. Open the homepage padlock → Admin. Use the configured owner email and initial password. Set a permanent password and save it privately. Open WNGN and create its league administrator, then create players. No SMS or email recovery is enabled. The owner cannot self-reset by changing the bootstrap variable.
6. Use the Postman collection with baseUrl set to your Render HTTPS address. Verify chat, roles, evidence, score approvals and tenant isolation with test users before onboarding anyone.

## Local learning

Use Node 22 or later. Run npm.cmd ci then npm.cmd test. The test runner downloads MongoDB on first use and uses an isolated temporary replica set. To develop, create .env locally with the render.yaml keys except NODE_ENV and NODE_VERSION. Generate WNGN_ADMIN_KEY with a password manager (48 random characters). Set ARENA_FREE_PILOT=true. Use a separate Atlas development database or a local replica set. Run npm.cmd run dev and open http://127.0.0.1:5000. After inline frontend edits run node refresh-headers.cjs and commit vercel.json too. Express reads the browser security headers from this file.

## Storage and limitations

lib/store.mjs implements the existing app's persistence operations using Mongoose and transactions. Sessions, media, presence, counters, platform metadata and tenants have separate collections. Tenant members, competitions and messages are embedded. IDs in the public tenant directory are slugs. Privileged changes go through the authenticated dashboard. The health check moved from / to /health.

Keep this a small test group. Requests still load all tenant documents and writes share a revision. A tenant must fit a MongoDB document. Monitor Atlas usage and backups. Community chat is filtered after 72 hours and cleaned at startup and once per minute while awake. TTL removal of expired files is asynchronous. Private messages persist. Paid features remain restricted. No live billing, verified phone ownership or automatic password emails. No independent audit or production capacity testing.
