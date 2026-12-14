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
