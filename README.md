# Naked Extra Crispy

[Naked Extra Crispy](https://nakedextracrispy.com/?c=github-readme) is a guide
to Buffalo wings. Compare scores out of 10, read tasting notes and check the
date of each review. You can browse without an account.

- [Denver and nearby cities](https://nakedextracrispy.com/cities/co/denver?c=github-denver)
- [New York City](https://nakedextracrispy.com/cities/ny/new-york-city?c=github-nyc)
- [Find a spot on the map](https://nakedextracrispy.com/map?c=github-map)

## Development

### Email during development

Local runs and Vercel previews skip email delivery by default. This includes
local production builds. Playwright and the GitHub test job disable delivery.

For a manual email test, start the app with `EMAILS_ENABLED=true pnpm dev`.
For a local build, use `EMAILS_ENABLED=true pnpm start`. Restart without the
setting to turn delivery off. Keep this setting out of local environment files.

The Vercel production site sends email by default. The manual Instagram
job enables its own notifications. Local runs of that script skip email unless
you explicitly enable it.

### Denver experiment

Use `pnpm run build` as the Vercel build command. After Next.js builds the site,
the Vercel production build applies only the [GuideVisit setup](prisma/migrations/20270101040000_guide_visits/migration.sql)
and the [measurement upgrade](prisma/migrations/20270101050000_guide_visit_measurement/migration.sql).
Vercel must expose `VERCEL=1`, `VERCEL_ENV=production`, `TURSO_DATABASE_URL`
and `TURSO_DATABASE_TOKEN` during the build. The token must permit the build
to create tables and indexes and add columns.

The build creates the table if necessary. It adds the three columns only
to the original nine-column table. Existing visits get `source = 'unknown'`
and null values for `engaged` and `share`. The build checks the table and
the `createdAt` index before it commits the transaction. An incompatible
schema causes a rollback and fails the build. Repeat builds keep all data.
After the upgrade, use this migration script for production rebuilds.
The original script rejects the extra columns.

Local builds, GitHub Actions and previews skip this step. Run
`node --test scripts/migrate-guide-visits.test.mjs` to test with temporary
databases. Do not use `migrate:prod` for this step. It imports data from Postgres.

Use a separate tag for each placement. For example, use
`/cities/co/denver?c=denver-friends-1` and
`/cities/co/denver?c=denver-social-1`. Use only lowercase letters, numbers,
underscores and hyphens, up to 40 characters. Keep personal information out of tags.

Sign in as an admin and open `/growth` for the last 7 days or
`/growth?days=28` for the last 28 days. Compare placements by campaign tag.
Each tag combines all landing pages and sources. Expand a tag with multiple
pairs to see each count. Direct includes apps that hide the referral source.
The 7-day goal for a first test is 5 engaged visits per placement. At 30 visits
per tag, the report also shows percentages for engagement and Maps clicks.
Treat them as rough estimates. Repeat the test before changing your approach.
Untagged visits and shared links appear separately.

A visit is a session that started in the selected period.
A new tag, a new tab or 30 minutes without a tracked action can start another
session. Each step counts once per session. We store a random ID in session
storage. We omit browsers that block it, signed-in admins and the exact tag
`smoke`. Visits from signed-out admins can count. Older rows stay in the database.

An engaged visitor chose a spot, guide, review or map, or took another action
after landing. Google Maps and directions show intent only. Shares count
successful handoffs to a share app or link copies. They cannot tell you how
many people received a link. Check visits tagged `share-guide` or `share-spot`
separately. The first-time reviewer count uses the earliest remaining rating
per non-admin account across the site.

Restaurant tracking began on Jan 1, 2027. We did not backfill earlier visits.
Each session counts once for opening Add a spot and once for saving a new
spot. A redirect to an existing spot does not count as a save.

### Instagram

We paused the schedule after 14 runs failed at login and reached no one.
This stops repeated password attempts and email alerts. Issue comments
cannot start the job. Do not retry automatically.

For a small test, manually post one Instagram Story per city. Use the city
link below in a link sticker. Compare visits and engagement by campaign
in `/growth`.

- Denver `https://nakedextracrispy.com/cities/co/denver?c=ig-story-denver-1`
- NYC `https://nakedextracrispy.com/cities/ny/new-york-city?c=ig-story-nyc-1`

The test does not require GitHub Actions. Only an authorized operator
should select **Run workflow** in **Instagram (manual run may publish)**.
The job can publish a queued post and send email.

To test the job locally, run `pnpm run build:post-to-instagram` in `scripts`,
then run `node --test post-to-instagram.test.mjs` there. The tests replace
Instagram and HTTP calls. An empty queue is a normal result. Check Instagram
before retrying a post that failed while saving its publication status.
