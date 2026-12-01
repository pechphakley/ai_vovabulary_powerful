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
