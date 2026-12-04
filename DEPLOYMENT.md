# Vercel deployment

Import the GitHub repository into Vercel. Use the Vite preset, Node 24,
`npm ci` to install, `npm run build` to build, and `dist` as output.
The committed vercel.json routes API requests to Express and serves the frontend separately.

Add GEMINI_API_KEY in Vercel Environment Variables before deploying. Keep it server-only;
never prefix it with VITE_. Set APP_URL to your deployment's HTTPS origin.
Redeploy after changing environment variables.

In Firebase Authentication, enable Google and add the deployed hostname (without
https:// or a path) to Authorized domains. The Firebase project configuration is
in firebase-applet-config.json; deploy firestore.rules to that project's configured
Firestore database separately. Google sign-in and Gemini billing are separate.

Verify /api/health, Google sign-in, vocabulary persistence, and a small AI request.
Check Vercel function logs for runtime errors and Google AI Studio for Gemini usage.

## Current limitations

- Local image uploads are disabled on Vercel because local disk is not durable.
  Image search remains available. Add durable object storage before enabling uploads.
  Existing local upload files are not included in Git.
- AI routes currently have IP-based, in-memory throttling, not authenticated per-user
  quotas. Caches/counters reset on cold starts and are not shared across instances.
  Configure spending controls in Google AI Studio; add authenticated quotas before
  opening paid AI access to a large public audience.
- Long AI requests may exceed the function's configured 60-second duration.
- If a real Gemini key was previously placed in .env.example, rotate it in Google AI Studio.
  The committed example contains placeholders only.

## Admin and shared learner library

1. Sign in to the learner site with your Google account. Copy your Firebase Auth
   UID from Firebase Console → Authentication → Users.
2. Set `VOCABMASTER_ADMIN_UID` to that UID in the server's environment. This
   initial administrator can assign Editor and Admin roles from the Users tab.
3. Configure Firebase Admin credentials for the project in
   `firebase-applet-config.json`. Locally, use Application Default Credentials
   or set `GOOGLE_APPLICATION_CREDENTIALS` to a service-account file stored
   outside the repository. On Vercel, set `FIREBASE_ADMIN_CREDENTIALS` to the
   service account JSON as a server-side environment variable. The service
   account needs Firestore read/write and Firebase Authentication user lookup
   and list permissions. Never commit credentials or place them in a
   `VITE_` variable.
4. Restart the local server or redeploy on Vercel. Open `/admin` and sign in
   with the bootstrap account. Create a word, save a draft, submit it, and
   publish it. Assemble a lesson from published words, then publish the lesson.
5. As a learner, open the published sections in Lessons or Vocabulary and
   save an item to your study library. Copies saved by learners keep their
   individual progress and remain available after the shared entry is
   unpublished. Published lessons include the word versions captured when
   the lesson was published. Publish a new lesson revision to update those words.

Admin data is accessed through the Express API. The Firestore rules' default
deny prevents browser clients from accessing catalog, role, and audit
collections directly. The public catalog endpoint serves only published copies.
