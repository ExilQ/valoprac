# Replays in the player's Google account

Since 13.26 a player can link a Google account. Every finished session's replay is then saved to the hidden app
folder of that account's Google Drive, and the replay library plays it in the browser from any computer.

Until the two secrets below exist, `GET /api/account` answers `available:false` and the site behaves as before:
replays stay in the browser and can be saved and opened as files.

## Setting it up (owner, once)

1. Google Cloud Console: create or pick a project and enable the **Google Drive API**.
2. Google Auth Platform → Branding: app name, support address, home page `https://valoprac.trade/`,
   privacy page `https://valoprac.trade/privacy.html`, authorised domain `valoprac.trade`.
3. Audience: **External**, then **Publish app** (In production). In Testing only listed test users can link, and
   Google ends their link after 7 days.
4. Data access: add the scope `https://www.googleapis.com/auth/drive.appdata`. Google lists it as non-sensitive.
5. Clients: create an OAuth client of type **Web application** with the authorised redirect URI
   `https://valoprac.trade/api/account/callback`. No JavaScript origin is needed.
6. Cloudflare dashboard → Workers → `valoprac` → Settings → Variables and Secrets: add `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET`, both of type **Secret**. A plain text variable is removed by the next deploy.

Never put the client secret in this repository, an issue or a chat. Changing it in Cloudflare unlinks every
browser, because the cookies are encrypted under it; saved replays stay where they are.

## How it works

- `worker/account.js` runs Google's authorization code flow with `state` and PKCE. The browser goes to Google and
  back in the same tab, so the page needs no Google script and the CSP and cross-origin isolation are unchanged.
- The refresh token and the account's address live in one cookie: AES-GCM, `HttpOnly`, `Secure`,
  `SameSite=Strict`, 180 days from the last use. There is no account database.
- `/api/replays` lists, saves, opens and deletes. A session is saved once: its id is a private property of the file.
  The title, date, length and eliminations are kept in the file's description for the list.
- Requests from other sites are refused by `Sec-Fetch-Site` and `Origin`.
- `src/app/replayAccount.ts` is the page's side; `finish()` in the store calls `autoSaveReplay`.
- Unlinking forgets the account in that browser only. Replays stay until the player deletes them.

## Tests

`worker/account.test.mjs` and `src/tests/replay-account-1326.test.tsx` run the real Worker and page code against
`worker/testing/fakeGoogle.mjs`. That stand-in follows Google's published Drive v3 description; it is not Google.
