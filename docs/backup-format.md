# Backup file format

The backup is one JSON document. Google Drive sync keeps it as the file `timedrive data.json`. Export saves it inside a page, `timedrive-YYYY-MM-DD.html` (see "The exported page" below). Import reads either the page or a bare `.json` file, such as one exported before December 2026:

```json
{
  "app": "timedrive",
  "schemaVersion": 1,
  "exportedAt": "2026-12-01T19:30:00.000Z",
  "data": {
    "tasks": [],
    "elephants": [],
    "dailyItems": [],
    "dailyChecks": [],
    "dayPlans": [],
    "memoir": [],
    "rewards": []
  }
}
```

## The exported page

Export saves one UTF-8 HTML page that opens in any browser without the app: a header (what it is, the range of days and the counts, when it was saved, how to load it back), days planned ahead, then every day newest first (memoir lines, then the main task, frog and steak, rigid tasks by time, the other tasks, and the daily tasks ticked that day), then goals with their steps, then frogs, inbox, daily tasks and small joys. It is written in the app's language at the time of export (English or Russian), has no scripts that run, loads nothing from the internet, and prints. Deleted and damaged records are not shown on the page. The page is built by `readablePage` in `src/domain/readable.ts`.

The backup above is inside the page, whole and unchanged, damaged and deleted records included:

```html
<script type="application/json" id="timedrive-data">{"app":"timedrive","schemaVersion":1,...}</script>
```

Every `<` in that JSON is written as `\u003c`, so no text in it can end the block; JSON reads it back as the same `<`. Import takes the text of this block (`backupTextFrom` in `src/domain/backup.ts`) and reads it like a `.json` file. A page without the block is refused as not a timedrive backup. To get the JSON out by hand, open the page in a text editor and copy what is between the two tags.

## Fields every record has

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Unique id, a UUID unless noted below |
| `createdAt` | ISO timestamp | When it was made |
| `updatedAt` | ISO timestamp | When it last changed. On import, the copy with the later `updatedAt` wins |
| `deletedAt` | ISO timestamp, optional | Set when deleted. Deleted records stay in the file so deletions carry over between devices |

Days are local dates written `YYYY-MM-DD`. Times are `HH:mm`, 24-hour.

## Tables

**tasks**

| Field | Type | Meaning |
|---|---|---|
| `title` | string | |
| `notes` | string, optional | |
| `kind` | `"rigid"` or `"flexible"` | Rigid tasks have a time. Flexible ones only a day, or none (inbox) |
| `tag` | `"frog"` or `"steak"`, optional | |
| `date` | day, optional | The day it's planned for |
| `time` | time, optional | Start time, rigid tasks only |
| `durationMin` | whole number, optional | Length in minutes, 0 or more. Rigid tasks only |
| `deadline` | day, optional | |
| `elephantId` | string, optional | The elephant this steak belongs to |
| `order` | number, optional | Position among the elephant's steaks, from 0 |
| `doneAt` | ISO timestamp, optional | Set when ticked |

**elephants**: `title`, `why` (optional), `targetDate` (day, optional), `status` (`"active"`, `"done"` or `"dropped"`).

**dailyItems**: `title`, `weekdays` (numbers, 0 = Sunday to 6 = Saturday), `active` (boolean), `order` (number).

**dailyChecks**: one per daily item ticked on a day. `id` is `<dailyItemId>_<day>`. Fields `dailyItemId`, `date`. Unticking sets `deletedAt`.

**dayPlans**: one per day with highlights. `id` is the day. Fields `date`, and optional `mainTaskId`, `frogId`, `mainSteakId` (task ids).

**memoir**: `date` (day), `text`, `weekEvent` (optional `true` on the entry chosen as its week's event, Monday to Sunday; added in December 2026 without a new schema version, because older versions keep a field they don't know).

**rewards**: `text`, `afterTaskId` (optional, the task that earns it), `claimedAt` (optional timestamp).

## Damaged records

Every record is checked when a file is read, by import and by Google Drive sync alike (`badField` in `src/domain/backup.ts`):

- `id` and the ids that point at other records are non-empty strings; `title`, `notes`, `why` and `text` are strings (empty is fine).
- Days are real `YYYY-MM-DD` dates (no February 30). Times are `HH:mm` from `00:00` to `23:59`. Timestamps start with `YYYY-MM-DDTHH:mm`, parse as dates, and are from 1970 or later.
- `kind`, `tag` and `status` hold one of the values listed above. `weekdays` is a list of whole numbers from 0 to 6. `durationMin` is a whole number of minutes, 0 or more. `order` is a finite number; `active` is `true` or `false`.
- The `id` of a day plan is its `date`, and the `id` of a daily check is `<dailyItemId>_<date>`. The app finds these two by that id, so one with another id could be shown but not changed.
- A field marked optional may be missing; `null` counts as missing. Fields this version doesn't know are kept as they are.

A record that fails is left out, and the rest of the file is read. Import says how many were left out and names the first; the file itself is never changed. Sync leaves damaged records in the Drive file as they are and never brings them onto a device. A file that isn't JSON, isn't from timedrive, is from a newer version, or has a table that isn't a list is refused whole, and nothing is written.

Records that got into a device's database before these checks (December 2026) stay in it untouched but are not shown; Export still writes them, so no copy loses anything.

## Versions

`schemaVersion` goes up whenever the format changes. The app reads every older version and upgrades it on import (see `migrations` in `src/domain/backup.ts`). A file from a newer version is refused with a message to update the app first, so nothing is half-read.

| Version | Change |
|---|---|
| 1 | First version |
