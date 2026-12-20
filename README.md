# Ledger by Rain

A personal finance tracker built with React, Vite, Firebase Authentication, and Cloud Firestore.

## Firebase setup

1. Create a Firebase project and keep it on the **Spark (no-cost) plan**. Do not attach a billing account if you want to avoid pay-as-you-go charges.
2. Register a Web app in the Firebase project.
3. In **Authentication → Sign-in method**, enable **Email/Password**.
4. Create a Cloud Firestore database. In **Firestore → Rules**, publish the contents of [`firestore.rules`](./firestore.rules). Republish this file when an app update changes the rules.
5. Copy the web app's API key, Auth domain, Project ID, and App ID into a local `.env.local` file, using [`.env.example`](./.env.example) as a template.
6. Run `npm install` and `npm run dev`.

The Firebase web configuration is included in the browser app and is not a private key. The Firestore security rules restrict each account to its own data; do not replace them with public read/write rules.

### GitHub Pages deployment

For the deployment workflow, add these **Actions variables** under the repository's **Settings → Secrets and variables → Actions → Variables**:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_APP_ID`

The Firebase API key is public app configuration, not an admin credential. Never put a Firebase service-account key in this frontend project.

If Firebase Authentication rejects the deployed app's domain, add its GitHub Pages host (for example, `raaiiinnn.github.io`) to **Authentication → Settings → Authorized domains**.

## Existing browser data

After signing in, the app offers to upload boxes and transactions from the current browser's existing IndexedDB database when the cloud account is empty. The upload is resumable and leaves the browser copy intact. Other devices will see the cloud data after signing in.

Choose **Continue without uploading** to use an empty cloud account; the offer can appear again on a later sign-in if that account still has no cloud data. Existing browser data is left untouched.

CSV export and import remain available inside each box.

On the dashboard, drag boxes or use the arrow buttons to reorder them. The order is saved to the signed-in account and follows it across devices.

On the sign-in screen, choose **Forgot password?** and enter your account email to request a reset link.

Use **Backup all data** on the dashboard to download one JSON file containing every box, its order, and all its transactions. This backup is unencrypted; store it somewhere private. CSV import/export remains available per box.

While signed in and connected, open copies of the app receive box and transaction changes from Firestore automatically. Live listeners read the initial box and transaction records and then read changed records as they happen, within Firebase's current free-tier quotas.

The transaction list opens to the current year by default; use the Year, Month, and Day filters to change the displayed period. The current-balance summary continues to include all transactions.

## Free-plan limits

The Firebase Spark plan currently includes 1 GiB of Firestore stored data, subject to Firebase's other quotas and plan terms. Keep the project on Spark to avoid pay-as-you-go billing; usage beyond no-cost limits can make the service unavailable until limits reset or the plan changes. See [Firebase pricing](https://firebase.google.com/pricing) for current limits.

## Development

```sh
npm run dev
npm test
npm run lint
npm run build
```
