# Track Your Hours

A quiet, open-source time tracker for people who want to measure more than one thing at once. Timers can run for hundreds or thousands of hours, continue while the page is closed, and never stop simply because you move to another activity.

## What it does

- Runs multiple activity timers concurrently
- Starts, pauses, resumes, renames, and resets individual activities
- Requires two confirmations before permanently resetting tracked time
- Shows the previous and next activity without cluttering the main timer
- Saves automatically to durable Cloudflare D1 storage
- Uses an anonymous recovery key instead of accounts, email, or passwords
- Keeps a local copy for offline use and offers a downloadable JSON backup
- Supports keyboard navigation: `Space` starts or pauses, and arrow keys move between activities

## How persistence works

On first use, the browser creates a random recovery key. The server stores only a SHA-256 hash of that key alongside the timer state. Anyone with the key can restore the timers, so users should keep it private.

The local browser copy makes the interface fast and lets it continue working when the network is unavailable. D1 is the durable source used to recover after browser data is cleared. The recovery panel also provides a portable backup.

This is intentionally account-free. Automatic cross-device sync without a login is not safely possible unless the devices share some secret, which is what the recovery key provides.

## Run locally

Requirements: Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

The local development environment creates its D1 table on first use. Generate a migration after changing the database schema:

```bash
npm run db:generate
```

Verify a production build and the rendered product shell:

```bash
npm test
```

## Deployment

The project is configured for Cloudflare-compatible Sites hosting. The logical D1 binding is declared in `.openai/hosting.json`, and the migration in `drizzle/` creates the timer storage table during deployment.

## Privacy notes

- No names, emails, passwords, or analytics are collected by the app.
- A recovery key is a bearer secret: possessing it grants access to its timers.
- Timer titles are user-entered data and are stored with the accumulated time.
- Hosting providers may retain normal request logs according to their own policies.

## License

MIT — see [LICENSE](LICENSE).
