# Garden of Mercy email dispatcher

This is a **separate Cloudflare Worker** for scheduled email delivery. It does not modify or replace the `mercygarden` Cloudflare Pages frontend and does not create a Render service or Cron Job.

## What it does

Every two minutes (UTC), Cloudflare invokes the Worker's `scheduled()` handler. It makes one authenticated request to:

`POST https://api.gardenofmercy.org/api/auth/internal/email/dispatch`

The backend remains responsible for claiming queued messages, Resend delivery, idempotency, retry/backoff, stale-job recovery, and recording permanent failures. The Worker only provides the scheduler. A non-2xx backend response or network error fails the scheduled invocation so it is visible in Cloudflare Worker logs.

## One-time deployment

Run these commands from this directory with Wrangler authenticated to the Garden of Mercy Cloudflare account:

```sh
npx wrangler secret put INTERNAL_JOB_TOKEN
npx wrangler deploy
```

When prompted, enter the **same value** as the backend Render `INTERNAL_JOB_TOKEN`. Do not commit it, put it in `.env`, or pass it on the command line.

The API base URL and two-minute UTC schedule are in `wrangler.jsonc`. The schedule can take several minutes (up to 15 minutes) to propagate after deployment.

## Local scheduled-handler test

```sh
npx wrangler dev --test-scheduled
```

Then invoke the local scheduled endpoint shown by Wrangler:

```sh
curl "http://localhost:8787/cdn-cgi/local/scheduled?format=json"
```

Use a non-production test token and API environment when testing against a live backend. Do not paste credentials into shell history.

## Operational checks

- In Cloudflare Dashboard → Workers & Pages → `gom-email-dispatch`, confirm the Cron Trigger is `*/2 * * * *`.
- Check invocation outcomes and errors in Worker Observability.
- Check backend delivery counts at `GET /auth/internal/email/status` using the internal bearer token from a secure operator environment.
- Keep `mercygarden` Pages deployment and configuration unchanged.
- If the Worker reports an upstream HTTP error, inspect backend logs and the email status endpoint; do not rotate the token unless the backend and Worker secrets are updated together.
