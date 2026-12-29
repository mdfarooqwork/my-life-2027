# Database and sync

## Tables

| Area | Tables |
|---|---|
| Account | `profiles` |
| Weekly library | `weeks`, `tasks` (types: recurring, one_time, backlog) |
| Timeline and completion history | `scheduled_tasks` |
| Goals and projects | `goals` > `milestones`, `projects` |
| Habits, mood | `habits` > `habit_logs`, `mood_logs` |
| Time, reading, fitness | `time_entries`, `books`, `fitness_logs` |
| Money | `expenses`, `savings_goals` > `savings_entries` |
| Learning, travel | `learning_items`, `travel_items` |
| Journal | `journal_entries` (daily, weekly) |
| Sync | `sync_state` (one counter per person) |

Dashboard figures are calculated from these records, so they cannot drift out of date.

A `scheduled_tasks` row holds its own title, duration, notes and completion. `task_id` only remembers where it came from. That is why copies stay independent, and why deleting a library task keeps its history. Copying a week creates new `tasks` rows, so earlier weeks never change.

Dates and times are stored as a calendar date and minutes after midnight. A 07:00 block stays at 07:00 when you travel.

## Access rules

- Row level security is on for every table. Policies allow only `auth.uid() = user_id`.
- Keys are `(user_id, id)`, so a record cannot link to another person's.
- The owner is set by a database trigger, not the browser. Signed-out visitors have no table access. No one can hard-delete through the app.

## Sync

1. An edit shows at once, is stored in the browser's IndexedDB with a queue entry, then sent by `push_changes`.
2. Each edit states the version it started from. If the cloud has a newer one, nothing is written and the current row comes back.
3. Edits to different fields are combined. Edits to the same field, or a deletion against an edit, wait for your choice. For journal text you can keep both.
4. `pull_changes` returns only what changed since the last sync, for all tables in one request.
5. Other devices learn of changes through Supabase Realtime. If that is unavailable, they check on focus, on reconnect and every minute.
