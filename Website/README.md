# Classwork

A minimal class board for deadlines and notices. Submissions are green, tutorials yellow, ISEs orange, and exams red. Deploy this repository as a Vercel project.

## Vercel setup

1. Import the repository into Vercel and leave **Root Directory** at the repository root.
2. Vercel uses `vercel.json` to run `npm run build` and publish `dist`.
3. Add the Firebase web app values as Vercel environment variables: `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, and `FIREBASE_APP_ID`.
4. Set `CLASS_HOST_KEY` to a long private key. It is checked by `/api/host` and is never put in the browser bundle. Change it only in Vercel's project settings, then redeploy. People with the key can obtain Admin access.
5. To enable the admin action that removes a classmate's existing posts, also set `FIREBASE_SERVICE_ACCOUNT_JSON` to a Firebase service account JSON value. Keep it private. The API removes that roll number's current deadline and notice documents.
6. Enable Cloud Firestore. Make sure your database rules suit your class before sharing the site. The browser Firebase configuration is public by design; it does not grant access by itself.

## Web submission reminders

1. In Firebase Console → **Project settings → Cloud Messaging**, create a Web Push certificate key pair and add its public key to Vercel as `FIREBASE_WEB_PUSH_VAPID_KEY`.
2. Add `FIREBASE_SERVICE_ACCOUNT_JSON` and a private `CRON_SECRET` to Vercel. The service account lets the reminder API send push messages; the cron secret protects its scheduled endpoint.
3. Deploy the site, sign in with Google, save your class batch, then open **Settings** to choose a time and enable browser notifications.

The reminder service checks each minute so each browser can receive submissions due tomorrow at its selected local time. Vercel Hobby only supports one scheduled run per day with up to 59 minutes of timing variation, so reliable per-user times require Vercel Pro or another once-per-minute scheduler. Whole-class submissions go to all opted-in browsers; batch submissions go only to opted-in browsers in that batch. No Firestore rule change is needed for notification tokens; the authenticated API stores them.

## Features

- Add, edit, and delete submission, tutorial, and ISE deadlines.
- Filter by category and sort by due date.
- Post, edit, and delete class notices.
- Sign in with Google and save your name and numeric roll number to your Firebase account.
- Deleted deadlines are archived for 30 days, then cleaned up the next time the board loads.
- Admin key entry enables a temporary admin session; the key itself stays in Vercel environment settings.

## Google sign-in and account profiles

1. In Firebase Console, open **Authentication → Sign-in method** and enable **Google**.
2. In **Authentication → Settings → Authorized domains**, add your deployed Vercel domain (for example, `your-project.vercel.app`).
3. Create Cloud Firestore in Mumbai (`asia-south1`).
4. In Firestore → **Rules**, paste `firestore.rules` and click **Publish**. Posts marked **Whole class** are readable by every signed-in classmate, while posts marked **Batch A/B/C** are readable only in the matching batch, admins included. Each person can edit or delete only their own deadlines and notices. Deleted deadlines remain in history for 30 days.
5. In Vercel, add the six Firebase web config values listed above, then redeploy.

The Google button signs into Firebase Authentication. Name and numeric roll number are saved to `users/{uid}`, linked to the Google account, and copied to new deadlines and notices. When Firebase is configured, Google sign-in must complete before the profile can be saved.

Existing records created before Google account linking have no `userId`, so the owner-only rules won't let classmates edit/delete them. An admin can remove matching existing posts with the Admin action; otherwise recreate them while signed in.

## Batch privacy

Batch privacy is enforced by `firestore.rules`, not just the page. The regular board requests and displays whole-class posts plus the signed-in person's selected batch; changing a batch refreshes that view and does not show the previous batch. Admins can still manage batch assignments, but their normal board view is also limited to their selected batch. A batch can be chosen once on a profile; to move someone to another batch, an admin edits `batch` in Firestore Console → `users` → that person's document. Older posts without a `batch` field remain stored; an admin can use **Restore older whole-class posts** to add only `batch: "all"` to legacy untagged posts/notices so they appear in every batch. Records already tagged A, B, or C are not changed.

A roll number identifies the class profile but does not independently verify it. Admin removal deletes the matching classmate's existing board posts; it does not prevent them from returning or posting again.

## Local preview

Open `index.html` directly. Without Firebase configuration, the board stores data in this browser only. Example entries appear on a fresh browser profile; the first real edit replaces them.

## Account dialog and admin names

The avatar button opens an **Account** dialog with three sections: **Profile** (Google sign-in, name, roll number, batch), **Settings** (light/dark theme) and **Admin key** (enter the key, admin tools, and a list of class admins). The footer **Settings** link opens the same dialog on the Settings tab.

Every signed-in classmate can see the **names** of the class admins. The names come from each document in the `admins` collection, so `firestore.rules` now lets any signed-in user read `admins/*`. Keep those documents to a single `name` field. An admin's name is filled in and kept up to date automatically from their saved profile name (the rules allow an admin to change only the `name` field on their own admin document). Admins are still added or removed only in the Firebase Console; republish `firestore.rules` after updating.
