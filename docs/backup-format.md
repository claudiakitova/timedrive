# Backup file format

Export writes, and Google Drive sync keeps, one UTF-8 JSON file named `timedrive-YYYY-MM-DD.json`:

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
| `durationMin` | number, optional | Rigid tasks only |
| `deadline` | day, optional | |
| `elephantId` | string, optional | The elephant this steak belongs to |
| `order` | number, optional | Position among the elephant's steaks, from 0 |
| `doneAt` | ISO timestamp, optional | Set when ticked |

**elephants**: `title`, `why` (optional), `targetDate` (day, optional), `status` (`"active"`, `"done"` or `"dropped"`).

**dailyItems**: `title`, `weekdays` (numbers, 0 = Sunday to 6 = Saturday), `active` (boolean), `order` (number).

**dailyChecks**: one per daily item ticked on a day. `id` is `<dailyItemId>_<day>`. Fields `dailyItemId`, `date`. Unticking sets `deletedAt`.

**dayPlans**: one per day with highlights. `id` is the day. Fields `date`, and optional `mainTaskId`, `frogId`, `mainSteakId` (task ids).

**memoir**: `date` (day), `text`.

**rewards**: `text`, `afterTaskId` (optional, the task that earns it), `claimedAt` (optional timestamp).

## Versions

`schemaVersion` goes up whenever the format changes. The app reads every older version and upgrades it on import (see `migrations` in `src/domain/backup.ts`). A file from a newer version is refused with a message to update the app first, so nothing is half-read.

| Version | Change |
|---|---|
| 1 | First version |
