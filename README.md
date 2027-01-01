# Naked Extra Crispy

## A site for crispy wing enthusiasts

### Email during development

Local runs and Vercel previews skip email delivery by default. This includes
local production builds. Playwright and the GitHub test job disable delivery.

For a manual email test, start the app with `EMAILS_ENABLED=true pnpm dev`.
For a local build, use `EMAILS_ENABLED=true pnpm start`. Restart without the
setting to turn delivery off. Keep this setting out of local environment files.

The Vercel production site sends email by default. The scheduled Instagram
job enables its own notifications. Local runs of that script skip email unless
you explicitly enable it.

### Denver experiment

Use `pnpm run build` as the Vercel build command. After Next.js builds the site,
the Vercel production build applies only [the GuideVisit migration](prisma/migrations/20270101040000_guide_visits/migration.sql).
Vercel must expose `VERCEL=1`, `VERCEL_ENV=production`, `TURSO_DATABASE_URL`
and `TURSO_DATABASE_TOKEN` during the build. The token must permit table and
index creation. The migration checks the table and the `createdAt` index
before it commits. If the schema is incompatible, the build fails. Repeat
builds keep existing data.

Local builds, GitHub Actions and previews skip this step. Run
`node --test scripts/migrate-guide-visits.test.mjs` to test with temporary
databases. Do not use `migrate:prod` for this step. It imports data from Postgres.

Use a separate tag for each placement. For example, use
`/cities/co/denver?c=denver-friends-1` and
`/cities/co/denver?c=denver-social-1`. Use only lowercase letters, numbers,
underscores and hyphens, up to 40 characters. Keep personal information out of tags.

Sign in as an admin and open `/growth`. Compare visits that opened Google Maps
with all visits for each tag. A Maps click indicates interest. It cannot confirm a
restaurant visit. Check first-time reviewers separately. That count uses the
earliest remaining rating per non-admin account across the site.

A visit uses a random ID in session storage. A new tag, a new tab or a gap of
30 minutes between tracked actions can start another visit. Each step counts
once per visit. The report excludes signed-in admins. Signed-out admin visits
can count. Browsers that block session storage are omitted. The report covers
seven days. Older database rows remain until removed.

For the Instagram job, run `pnpm run build:post-to-instagram` in `scripts`,
then run `node --test post-to-instagram.test.mjs` there. The tests replace
Instagram and HTTP calls. An empty queue is a normal result. Check Instagram
before retrying a post that failed while saving its publication status.
