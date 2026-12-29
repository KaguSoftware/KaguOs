# KaguOS API

One key, two ways in: tools for Claude (`/api/mcp`) and plain HTTP (`/api/v1`).

## Keys

Admin > API. A key acts as the person who made it: every access rule of the app
applies to it, checked by the database on every call. It is shown once.

| It may | Scope | Notes |
|---|---|---|
| Read everything you can open | `platform:read` | Works while you are an admin |
| Add, change and delete | `platform:write` | Every change is logged in `api_writes` |
| Read stored passwords and test logins | `secrets:read` | Never included in the others |
| Read finance | `finance:read` | Works while you are in Finance |
| Record finance entries | `finance:write` | Through the finance tools, with previews |

At most 120 requests a minute for each key. Keys starting with `kfin_` are older
finance keys and keep working. Demo rows are never returned.

## HTTP

Send `Authorization: Bearer <key>`. Answers are `{"data": …}` or `{"error": "…"}`.

```
GET    /api/v1                              every table, column and action the key opens
GET    /api/v1/projects?status=active       rows, with total, limit and offset
GET    /api/v1/projects/<id>
POST   /api/v1/projects        {"name": "New site", "status": "active"}
PATCH  /api/v1/projects/<id>   {"status": "paused"}
DELETE /api/v1/projects/<id>
POST   /api/v1/actions/team_decide   {"p_body": "One list", "p_reason": "less to check"}
```

Reading: `column=value`, or `column.op=value` with `neq gt gte lt lte contains in is_null`.
`order=-created_at` (minus is newest first), `limit` up to 200, `offset`, `columns=id,name`.

## Good to know

- A change through the API saves the row and runs the database's own rules. It does
  not send the bell notifications the app's buttons send.
- Agreed is only for its five members. Meetings and their notes are rows in
  `team_meetings` (`title`, `held_on`, `attendees`, `notes`, `closed_at`); the other
  `team_*` tables change only through actions. Give an action the meeting's id as
  `p_meeting` to file a decision or to-do under it.
- A test result is recorded with `POST /api/v1/actions/record_test_result`
  `{"p_case_id": "…", "p_status": "pass", "p_environment": "prod"}` (add `p_note` for a
  failure, which files a debug task as it does in the app). Screenshots can't be sent.
- Finance tables are read-only here. To write, use the finance tools: [MCP.md](../finance-v2/MCP.md).
- People, access rights, messages and payment plans are read-only.
- A new table is closed to the API until it is added to `private.api_tables()` (0102).

Tests: `bash scripts/test-api-db.sh` (needs a local Supabase).
