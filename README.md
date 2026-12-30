# Cache Temperature for OpenChamber

See how warm the selected chat's prompt cache is: **Hot**, **Warm**, **Cooling** or **Cold**, with the time left and the cached tokens at stake.
It shows in the right rail, on the phone and in Work Status.

## Install

In OpenChamber 2.12.1 or later, open **Settings → Extensions**, paste this repository's URL into **Folder, ZIP, or URL**, and approve the local service and its read-only OpenCode access.

## Where the lifetime comes from

| Chat | Lifetime in **Auto** |
|---|---|
| Claude Agent | The real 5 minutes or 1 hour, read from Claude Code's transcript |
| Claude Agent, no transcript found | 1 hour, or 5 minutes for subagents |
| Anthropic API | 5 minutes |
| OpenAI GPT-5.5 and later | 30 minutes |
| Older OpenAI models | 5 minutes |
| Other providers | Unknown until you choose one |

The **Lifetime** row always says which of these is in use.
You can choose another lifetime, including your own number of minutes, and it is saved per provider.

OpenAI publishes a minimum or typical time, not an expiry, so its cache may last longer.
A ChatGPT subscription has no published lifetime, so the API values are an estimate for it.

## When it counts from

By default it counts from the last model call, because each call refreshes the cache.
You can count from your last prompt instead.
Keep-alive requests are not counted.

## Privacy and permissions

The local service runs with your user's access, like every OpenChamber extension service.
It reads the selected chat through OpenChamber's approved OpenCode connection.
For Claude Agent chats it also reads the end of Claude Code's transcript files in that chat's folder (`~/.claude*/projects`), only to find the cache lifetime and token counts.
It does not read OpenCode's database, send model requests, change settings or send data anywhere.

## Build from source

`bun install`, `bun run build`, `bun run check`, `bun run test`.
