# Test report

Run on 29 December 2026 against the production build, in Chromium, with a laptop-sized and an emulated Pixel 7 session.

**What was real:** PostgreSQL 16 with the project's own migrations and access rules, the built app with the security headers from `vercel.json`, the service worker, and the official Supabase client.

**What was simulated:** Supabase's sign-in and REST servers were replaced by a small local stand-in (`tests/server.mjs`), because no Supabase account was available.

## Results

```
PASS  Signed-out visitors see only the sign-in page
PASS  Registration
PASS  Wrong password is refused, right one signs in
PASS  Creating a task puts it in the library only
PASS  Mouse drag schedules a copy, the original stays, height = duration
PASS  One task duplicated onto five days, Monday to Friday
PASS  Completing and editing one copy leaves the others and the original alone
PASS  Editing the original does not change scheduled copies
PASS  Move to another day and resize one copy
PASS  Schedule survives reload
PASS  Laptop changes appear on the phone
PASS  Phone: press, hold and drag from the library onto the timeline
PASS  Phone: a normal swipe scrolls and moves nothing
PASS  Phone: tap an empty time to schedule from the library
PASS  New week: copy from the previous week, history untouched
PASS  Journal: write on the phone, autosave, read on the laptop
PASS  Journal: edit, keyword search, date search, calendar, weekly entry
PASS  Installable: manifest, icons and an active service worker
PASS  Offline: the app reopens, shows records, and queues edits that are sent later
PASS  Different fields edited on two devices are merged
PASS  Same text edited on two devices: nothing overwritten, both can be kept
PASS  Cloud unreachable: shown as offline, edits kept, then sent
PASS  Cloud refuses a change: sync error is shown, other changes still go through
PASS  Two devices ticking the same habit meet in one record
PASS  Every tracker saves to the cloud
PASS  No page scrolls sideways at phone width
PASS  Expired session offline still opens the planner; online it renews itself
PASS  Password reset link: choose a new password, sign in with it
PASS  Row level security: another account can read and change nothing
PASS  Row level security: signed-out requests are refused, every table is covered
PASS  A repeated upload (lost reply) does not duplicate or conflict wrongly
PASS  Lost reply in the app: no duplicate, no false conflict
PASS  Backup file restores everything into a brand-new account
PASS  An idle device downloads almost nothing
PASS  Automatic cloud backup: encrypted, decrypts to a file the app can restore
PASS  Signing out removes this device’s copy, the cloud copy stays
PASS  No script errors in any page
37 passed, 0 failed
```

Six unit tests of the merge rules also pass (`npm test`).

## Not tested yet

These need your accounts or your devices. SETUP.md steps 5 to 7 cover them.

- The live Supabase project, including its real sign-in server and live-update signal
- The deployed Vercel address
- Confirmation and password-reset email delivery (the reset page itself was tested)
- Installing on a real Android phone and Windows laptop (the browser's own installability check passes)
- Dragging with a finger on a physical phone (tested with emulated touch)
- The GitHub backup workflow (the script it runs was tested locally, without the encrypted connection)
- Safari and Firefox

## Run it again

`npm run verify:live` checks your real project. The full suite needs a **throwaway local** PostgreSQL, which it erases: `npx playwright install chromium`, then `PGPORT=5432 npm run test:e2e`.
