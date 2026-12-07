# Google sign-in

The sign-in and account creation screens now offer Continue with Google above the email form. The white button uses the official Google G and a locally served Google Sans font, with loading, disabled, keyboard focus and reduced-motion states. Existing email/password and recovery flows remain available.

## Enable the hosted provider

**Live diagnosis, 2 December 2026:** a single read-only request to AYAN's public Auth settings returned HTTP 200 and `external.google=false`. The user's authorization screenshot also reports `Unsupported provider: provider is not enabled`. This is a confirmed hosted-provider configuration blocker, not an indication that a new frontend API key is required. No provider settings were modified and no account login was performed.

Open [AYAN Google provider settings](https://supabase.com/dashboard/project/fgrqdkqbtkzlyblynlth/auth/providers?provider=Google). Enable Google, supply a valid Google Web OAuth Client ID/Client Secret, and save. In Google Cloud the standard callback for this configured project is `https://fgrqdkqbtkzlyblynlth.supabase.co/auth/v1/callback`; confirm it matches the value shown by Supabase. The connected management account cannot access this project, so its owner must complete that configuration.

The app now checks public provider settings before starting Google authorization. An explicitly disabled provider stays on AYAN with a fixed, clear message and keeps email sign-in available. A settings outage, malformed response or unknown status does not falsely disable the existing OAuth flow. The preflight has a four-second timeout, rejects redirects, sends only the already-public publishable key, and neither reads accounts nor writes settings. No Google secret is sent by the frontend.

1. Open [Google Cloud credentials](https://console.cloud.google.com/apis/credentials). Configure the OAuth consent screen for AYAN, then create an OAuth client of type **Web application**. If the consent screen is in testing mode, add the Google accounts you will test with.
2. Open your project in [Supabase](https://supabase.com/dashboard), then **Authentication > Sign In / Providers > Google**. Copy the callback URL displayed there into the Google client's **Authorized redirect URIs**. For a standard hosted project it has the form `https://YOUR_PROJECT.supabase.co/auth/v1/callback`. Use the actual value shown in your dashboard.
3. In Supabase's Google provider settings, enable Google and paste the Google client ID and client secret. Save. Never put the client secret in frontend code, a `VITE_` variable, or a chat message. The app needs no new Google-specific frontend environment variables.
4. In **Authentication > URL Configuration**, retain your existing email/recovery URLs and add the local callback patterns for the origins you use:

   ```text
   http://127.0.0.1:5173/auth/callback?flow=google&next=**
   http://localhost:5173/auth/callback?flow=google&next=**
   ```

   Adjust the port if your Vite server uses another port. For production add the same exact callback path and query prefix on your actual HTTPS app origin, and set the Site URL to that origin. Restrict patterns to origins you control; the wildcard above covers the encoded return destination. Keep the Google Cloud redirect URI pointed at Supabase, not the Vite callback.
5. Open AYAN's sign-in page, select Continue with Google, and complete consent in the same browser. Confirm the app returns to the intended workspace page and that signing out works. Also test cancellation, an existing email account, and a fresh Google account. Existing account linking behavior is controlled by Supabase's identity rules.

## Implementation and security

- Uses the installed Supabase client's existing PKCE flow and automatic callback session exchange. It does not run a second code exchange.
- Callback return destinations pass through the existing `safeNext` allowlist. External redirects and token-carrying destinations are rejected.
- The Google button is outside the email form, so empty email/password fields do not prevent OAuth.
- Provider errors show fixed, human-readable messages; provider response details are not reflected into the page.
- No extra Google API scopes, client secrets, service-role keys, database migrations or changes to RLS were introduced.
- Authentication still uses the existing Supabase session and backend authorization.

## Verification

Current focused verification: `node --import tsx --test tests/google-auth.test.ts` covers the existing PKCE/callback behavior plus enabled/disabled/unknown provider settings, outages and unsafe targets. The disabled-provider browser scenario is prepared but unexecuted because the earlier browser-execution review restriction remains unresolved. Actual Google consent and successful hosted session completion still require enabling the provider first. Older verification checkpoints below are historical.

- `npm run typecheck`: PASS.
- `npm test`: PASS, 154 tests, including five focused Google OAuth/PKCE/redirect/error tests.
- Offline React render: sign-in/sign-up contain the social button before the email form; password recovery does not.
- Three browser scenarios were added for OAuth initiation, callback routing and cancellation. They have not been executed in this environment.
- Live Google consent, hosted provider settings, current browser layouts and a new production build remain UNVERIFIED. Earlier browser/build runs were blocked by automatic approval review because the environment attempted external Visual Studio telemetry. No production settings were modified.

## Asset provenance and references

- Google G: unchanged download from [Google Identity's official asset](https://developers.google.com/static/identity/images/g-logo.png), stored at `public/images/auth/google-g.png`.
- Google Sans Medium Latin: downloaded through [Google Fonts](https://fonts.googleapis.com/css2?family=Google+Sans:wght@500&display=swap), stored at `public/fonts/google-sans-latin-500.woff2`. The bundled `google-sans-OFL.txt` includes its copyright and SIL Open Font License.
- [Google sign-in branding](https://developers.google.com/identity/branding-guidelines)
- [Supabase Google provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)
- [Supabase redirect allowlist](https://supabase.com/docs/guides/auth/redirect-urls)
