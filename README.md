# timedrive

A day planner for Gleb Arkhangelsky's Time Drive method, in English and Russian. It runs as an iPhone app or in the browser on a phone or a computer, works offline, and keeps everything on your device.

<p>
  <img src="docs/screenshots/en-promax-plan.png" alt="Plan for the day" width="240">
  <img src="docs/screenshots/ru-promax-week.png" alt="Week plan in Russian" width="240">
  <img src="docs/screenshots/en-promax-goals.png" alt="Elephants with progress" width="240">
</p>

I used the iOS app «Тайм-Драйв: Ежедневник по методу Архангельского» for years. It disappeared from the App Store, so I made a new one that follows the same layout and can't lose its data the way the old one did.

## Use it

On iPhone, get it from the [App Store](https://apps.apple.com/app/id6850468966). It's free and needs iOS 16 or later.

Or open **https://timedrive.nubifere.com/** in Safari, then Share → Add to Home Screen. It opens like an app, works without internet, and can sync with Google Drive, which the App Store app can't do yet. On a computer, open the same address in any browser.

On Android, download the .apk file from the latest [Android release](https://github.com/claudiakitova/timedrive/releases?q=android) and open it. Android asks once to allow installing apps from the browser or Files. Or open the address in Chrome and choose Install app.

## What's in it

- **Plan**, by day or by week. The main task, the frog and the steak of the day sit at the top, then rigid tasks (tied to a time), flexible tasks (any time that day) and daily tasks to tick off. Unfinished flexible tasks from earlier days can be moved to today in one tap.
- **Goals**: elephants, each cut into steaks, with progress. Send a steak to today.
- **Lists**: frogs and how long each has waited, an inbox for tasks with no day yet, daily tasks by weekday, and small joys earned by finishing a task.
- **Memoir**: what went well, by day, week or year. In the evening the plan asks for one good thing.
- **More**: a tip of the day, language, Google Drive sync, export and import, and automatic copies.

## Your data

Everything is stored on your device, by the browser or by the iPhone app. There's no account, and nothing is sent anywhere unless you turn on Google Drive.

- **Export** saves one page (.html) with all your data. It opens in any browser and prints, and Import loads it back. On iPhone it opens the share sheet, so you can save it to Files or iCloud Drive.
- **Import** merges a file into what's there. For each record the newer copy wins, and deletions carry over, so you can move data between a phone and a laptop by exporting on one and importing on the other.
- **Automatic copies**: one a day, plus one before every import or restore. The last 14 stay on the device and can be restored from More.
- **Google Drive** (optional): sign in with Google in More, and the app keeps a file called "timedrive data.json" in your Drive and syncs it with every device you sign in on, a few seconds after each change and whenever you open the app. It uses the `drive.file` permission, so it can only see that one file, not the rest of your Drive. Drive keeps earlier versions of the file. There's no server in between: the browser talks to Google directly. See the [privacy page](https://timedrive.nubifere.com/privacy.html).

The file format is documented in [docs/backup-format.md](docs/backup-format.md), so the data can be read without this app.

Safari can clear a website's storage when it hasn't been opened for a while. Apps added to the Home Screen are exempt, which is one more reason to add it there. Export now and then anyway.

## Run it locally

Needs Node 22 or newer.

```
npm install
npm run dev          # http://localhost:5173
npm test             # domain rules and storage
npm run test:e2e     # one full day in a real browser, on small and large phones and a desktop
npm run build        # the static site, in dist/
```

## How it's put together

| Folder | What's in it |
|---|---|
| `src/domain/` | Plain TypeScript, no browser code: the records (`types.ts`), the method's rules (`plan.ts`), the backup file and merging (`backup.ts`). |
| `src/sync/` | Google sign-in and syncing with the file in Google Drive. |
| `src/data/` | The browser database (Dexie on IndexedDB) and every write the app makes (`store.ts`). |
| `src/i18n/` | English and Russian strings, and the tips. |
| `src/screens/`, `src/ui/` | The screens and shared pieces, in React. |
| `e2e/` | Playwright tests. |
| `scripts/` | Icon rendering and README screenshots. |

Nothing is ever deleted outright: a deleted record gets a `deletedAt` date. That's what lets two copies of the data be merged, and it's what a sync between devices or a native iOS app would build on later.

## Not affiliated

This is an independent app inspired by the Time Drive method. It isn't connected to Gleb Arkhangelsky, Alpina Publisher or the makers of the original app, and it doesn't use their text, illustrations or icons. The tips are written for this app.

## License

[MIT](LICENSE)
