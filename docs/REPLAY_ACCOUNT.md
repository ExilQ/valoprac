# History, settings and replays in the player's Google account

Since 13.26 a player can link a Google account. Every finished session's replay is then saved to the hidden app
folder of that account's Google Drive, and the replay library plays it in the browser from any computer.

Since 13.32 the same link also keeps training results and preferences the same in every linked browser (see Sync below).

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

## Sync

`/api/sync` lists, reads, writes and deletes a second kind of file in the same app folder, told apart from replays by its
type (`application/x-valoprac-sync`). No new permission, server storage or paid resource. All are gzip JSON:

| File | Holds |
| --- | --- |
| `history-<browser>-<yyyymm><a,b,c>` | Results one browser recorded in a ten-day period, without shots or replay |
| `settings` | Preferences as named entries, with the settings revision |
| `cleared-<time>` | Results up to this time were deleted |

- `src/app/accountSync.ts` runs a sync on loading the site, after a session, after a changed setting, on returning to the
  tab after ten minutes, and on the button. One browser syncs in one tab at a time (Web Locks).
- Results only add up. Each browser writes its own files, so two never write the same one, and reads the others when
  their checksum changed. The local store keeps 3,000 results and full detail for the newest 20 (`src/storage/history.ts`).
- Preferences merge entry by entry against fingerprints of the last synced state (`src/app/sync/entries.ts`). When both
  sides changed the same one, lists are combined and a single value keeps this browser's. A browser that is linked for
  the first time with settings of its own asks which side to keep.
- Graphics, screen shape, diagnostics and the training being set up are left out (`LOCAL_FIELDS`). A new setting
  syncs by itself; a new preference with its own storage key must be added to `PREFERENCES`.
- Nothing is applied while a session runs. A browser says which version its preferences were merged from
  (`X-Sync-Over`); if the account holds another by then, the Worker answers 409 and the browser merges again. Drive has
  no conditional write, so two saves that reach Google within the same moment can still overwrite each other.
- 3,000 results are about 0.7 MB in some 50 files; a session sends its own period again, up to some 15 KB.

## Tests

`worker/account.test.mjs`, `src/tests/replay-account-1326.test.tsx` and `src/tests/account-sync-1332.test.ts` run the real Worker and page code against
`worker/testing/fakeGoogle.mjs`. That stand-in follows Google's published Drive v3 description; it is not Google.
