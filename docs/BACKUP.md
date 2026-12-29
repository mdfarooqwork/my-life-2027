# Backup, recovery and limits

**Free hosting does not mean backed up.** As far as I know, Supabase's free plan has no backups you can restore from, and pauses a project after about a week without use. Confirm this on [the pricing page](https://supabase.com/pricing). Keep your own copies.

## Make backups

**By hand, about once a week.** Settings > Download full backup. The file holds everything, including your journal in plain text, so store it somewhere private.

**Automatically, every week (optional).** `.github/workflows/backup.yml` saves an encrypted file to your private GitHub repository, kept for 90 days. It also touches the database weekly. In GitHub, **Settings > Secrets and variables > Actions**, add:

| Secret | Value |
|---|---|
| `DATABASE_URL` | Supabase > Connect > **Session pooler** connection string, with your database password. The direct address may not be reachable from GitHub. |
| `SUPABASE_CA_CERT` | Supabase > Database settings > SSL > download the certificate and paste its text |
| `BACKUP_EMAIL` | The email you sign in with |
| `BACKUP_PASSPHRASE` | A long passphrase you also keep in a password manager. Without it the file cannot be opened. |

Then run it once: **Actions > Backup > Run workflow**, and check that it is green and has a file attached.

To open one: download and unzip the artifact, then in PowerShell, in the project folder:

```
$env:BACKUP_PASSPHRASE = "your passphrase"
npm run backup:decrypt -- my-life.enc my-life.json
```

## Recover

- **Deleted something:** press Undo, or Settings > Show deleted records > Restore.
- **Cleared the browser, new phone or laptop:** sign in. Everything downloads again. Changes that were still waiting to be sent on the old device are not in the cloud.
- **Project paused:** open the Supabase dashboard and press Resume. Meanwhile the app keeps working from this device's copy and sends your changes afterwards. Projects left paused for a long time may no longer be resumable, so do not wait.
- **Project lost or unusable:**
  1. If a device still shows your data, download a full backup from it **before** signing out.
  2. Create a new project with steps 1 and 4 of SETUP.md, and update the two Vercel variables and redeploy.
  3. Create your account, then Settings > Restore from backup.

Restoring only adds records that are missing or deleted. It never overwrites one that exists.

## Free limits

| Service | Limit, from memory | What happens |
|---|---|---|
| Supabase database | 500 MB | Becomes read-only. The app keeps edits on the device and says so. |
| Supabase traffic | 5 GB a month | Requests may be restricted |
| Supabase activity | Pauses after about 7 days unused | Resume from the dashboard |
| Vercel Hobby | About 100 GB traffic a month, personal use only | Site may be paused |

Neither free plan charges you for going over, as long as you do not upgrade or add a card. Text is small: a page of journal a day is a few megabytes a year. The app downloads only what changed, and Settings shows the storage used.

### When space runs out

Download a full backup first. Then remove old deleted records in the SQL Editor (this cannot be undone):

```sql
delete from public.journal_entries where deleted_at < now() - interval '90 days';
delete from public.scheduled_tasks where deleted_at < now() - interval '90 days';
```

After that, sign out and in on each device.

## Privacy, plainly

Other accounts cannot read your records; the database itself refuses. Data is encrypted in transit. The journal is **not** end-to-end encrypted: anyone with access to your Supabase dashboard can read it, so use a strong password and two-factor sign-in there and on GitHub and Vercel. Each signed-in device keeps a readable copy for offline use. Signing out removes it.
