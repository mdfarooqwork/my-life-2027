# Put My Life 2027 online

You need free accounts at GitHub, Supabase and Vercel. Do not enter a card anywhere; none of these steps needs one.

Check the current free limits first, since they change: [Supabase pricing](https://supabase.com/pricing), [Vercel Hobby](https://vercel.com/docs/plans/hobby). The figures in these guides are from memory and were not checked online when the app was built.

## 1. Supabase: database and sign-in

1. Create a project on the **Free** plan. Choose the Mumbai region if it is offered. Save the database password in a password manager.
2. Open **SQL Editor**. Paste all of `supabase/migrations/20261229000001_tables.sql` and press Run. Then do the same with `20261229000002_security_and_sync.sql`. Run each file once, in that order.
3. Open **Authentication > Sign In / Providers > Email**. Keep email sign-in and email confirmation on. Set the minimum password length to 10.
4. Open **Project Settings > API Keys**. Copy the **publishable** key, and copy the project URL. Never use the secret (service role) key in this app.

## 2. GitHub: the code

1. Create a new **private** repository called `my-life-2027`, with no README.
2. With [GitHub Desktop](https://desktop.github.com): File > Add local repository, choose the unzipped folder, let it create the repository, commit, then Publish and keep it private.

`.gitignore` already keeps `.env.local` and backups out of GitHub.

## 3. Vercel: hosting

1. Sign in to Vercel with GitHub on the **Hobby** plan. Choose **Add New > Project** and import `my-life-2027`. Vercel detects Vite.
2. Before pressing Deploy, add two environment variables for **Production**:
   - `VITE_SUPABASE_URL`: the project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: the publishable key
3. Deploy. You get a free address such as `https://my-life-2027-xxxx.vercel.app`.

If you change a variable later, redeploy. The values are built into the app.

## 4. Connect the two

In Supabase, open **Authentication > URL Configuration**. Set **Site URL** to your Vercel address, and add the same address under **Redirect URLs**. Without this, confirmation and password-reset emails open the wrong page.

## 5. Your account

1. Open your Vercel address and create your account. Use the same email as your Supabase login: on the free plan, Supabase's built-in email sender only delivers to members of your Supabase organisation, and only a few messages an hour.
2. Confirm from the email, then sign in.
3. When your account works, go to **Authentication > Sign In / Providers** and turn off **Allow new users to sign up**, so nobody else can use your database. Do step 6 first if you want to run the live check.

## 6. Check the live system

This is the proof that saving, sync and privacy work on your real project.

1. In Supabase, **Authentication > Users > Add user**, create two test users with auto-confirm ticked.
2. Copy `.env.example` to `.env.local`, fill in the two values, and add:

   ```
   TEST_EMAIL_A=...
   TEST_PASSWORD_A=...
   TEST_EMAIL_B=...
   TEST_PASSWORD_B=...
   ```
3. Install [Node.js](https://nodejs.org) 22 or newer. In the project folder run `npm install`, then `npm run verify:live`. Every line should say PASS.
4. Delete the two test users.

Then try it by hand: add a task on the laptop and watch it appear on the phone, and write a journal line on the phone and find it on the laptop.

## 7. Install it

- **Android:** open the address in Chrome, sign in, then menu > Install app (or Add to Home screen).
- **Windows:** in Chrome or Edge, use the install icon in the address bar.

## Separate development and production

The free plan has allowed two active projects. Create a second one for development, run the two SQL files in it, and use its values in `.env.local` and in Vercel's **Preview** environment. Your real data stays in the production project only.

## Later changes to the database

Never edit a migration that has already run. Add a new file in `supabase/migrations`, download a backup, run the file in the development project, then in production.

## If something is wrong

| You see | Do this |
|---|---|
| Connect the database | The Vercel variables are missing. Add them and redeploy. |
| The database is missing the sync functions | Run the second SQL file. |
| Offline, although the internet works | The project may be paused. Open the Supabase dashboard and resume it. |
| Invalid path specified in request URL | `VITE_SUPABASE_URL` must be only `https://….supabase.co`, with nothing after it. |
| No confirmation email | See step 5.1, and check spam. |
