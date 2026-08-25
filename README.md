# Checkout the deployment here

https://track-your-hours.track-your-hours.workers.dev/

# Track Your Hours

A quiet, open-source practice tracker for people who want to measure more than one thing at once. It combines a multi-activity hours timer, a calm home overview, and a 108-count mantra chanting record.

## What it does

- Runs multiple activity timers concurrently
- Starts, pauses, resumes, renames, and resets individual activities
- Requires two confirmations before permanently resetting tracked time
- Shows the previous and next activity without cluttering the main timer
- Expands the full previous/next activity stack on hover while keeping only the nearest activity open at rest
- Lists every activity and its live elapsed time on the home page
- Counts mantra chants in rounds of 108 and records every completed mala
- Preserves a dated lifetime mala history while letting the current round return to zero
- Saves automatically to durable Cloudflare D1 storage
- Uses an anonymous recovery key instead of accounts, email, or passwords
- Keeps a local copy for offline use and offers a downloadable JSON backup
- Supports keyboard navigation: `Space` starts or pauses, and arrow keys move between activities

## How persistence works

On first use, the browser creates a random recovery key. The server stores only a SHA-256 hash of that key alongside the timer state. Anyone with the key can restore the timers, so users should keep it private.

The local browser copy has no application-set expiration, makes the interface fast, and lets it continue working when the network is unavailable. Browser data can still be manually cleared or evicted, so D1 remains the durable source used for recovery. The recovery panel also provides a portable backup and can restore that JSON file. The backup contains the recovery key, so it must be protected like a password.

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

Run the Worker/D1 security smoke tests against a local server:

```bash
# Terminal 1
npm run dev

# Terminal 2
TRACKER_TEST_URL=http://localhost:3000 npm run test:security
```

## Privacy notes

- No names, emails, passwords, or analytics are collected by the app.
- A recovery key is a bearer secret: possessing it grants access to its timers.
- The key lives in local storage so the user can copy it. Any script executing on the same origin could read it, which is why the app forbids third-party scripts and sends a CSP. Device malware and a compromised hosting account remain outside the app's protection boundary.
- Downloaded backup JSON contains the recovery key. Store it privately and never attach it to public bug reports or commit it to Git.
- Timer titles are user-entered data and are stored with the accumulated time.
- Hosting providers may retain normal request logs according to their own policies.

## License

MIT — see [LICENSE](LICENSE).
