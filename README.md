# Classwork

A minimal class board for deadlines and notices. Submissions are green, tutorials orange, and ISEs red. Deploy the `outputs` folder as a Vercel project.

## Vercel setup

1. Import the repository into Vercel and set **Root Directory** to `outputs`.
2. Vercel uses `vercel.json` to run `npm run build` and publish `dist`.
3. Add the Firebase web app values as Vercel environment variables: `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, and `FIREBASE_APP_ID`.
4. Set `CLASS_HOST_KEY` to a long private key. It is checked by `/api/host` and is never put in the browser bundle. Change it only in Vercel's project settings, then redeploy. People with the key can obtain Admin access.
5. To enable the admin action that removes a classmate's existing posts, also set `FIREBASE_SERVICE_ACCOUNT_JSON` to a Firebase service account JSON value. Keep it private. The API removes that roll number's current deadline and notice documents.
6. Enable Cloud Firestore. Make sure your database rules suit your class before sharing the site. The browser Firebase configuration is public by design; it does not grant access by itself.

## Features

- Add, edit, and delete submission, tutorial, and ISE deadlines.
- Filter by category and sort by due date.
- Post, edit, and delete class notices.
- Save a roll number in this browser and attach it to new posts.
- Deleted deadlines are archived for 30 days, then cleaned up the next time the board loads.
- Admin key entry enables a temporary admin session; the key itself stays in Vercel environment settings.

A roll number is not identity verification. Admin removal deletes a classmate's existing board posts; it does not block them from visiting or posting again. For verified accounts or account bans, add Firebase Authentication and enforce access in Firestore Security Rules.

## Local preview

Open `index.html` directly. Without Firebase configuration, the board stores data in this browser only. Example entries appear on a fresh browser profile; the first real edit replaces them.
