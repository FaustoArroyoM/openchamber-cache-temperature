# Prompt Cache Countdown for OpenChamber

See the selected chat’s prompt-cache countdown, last prompt, last model request and most recent cache activity in the right rail or Work Status.
The timer follows the selected chat and starts at the last submitted prompt.

## Install

In OpenChamber 2.12.1 or later, open **Settings → Extensions**, paste this repository's URL into **Folder, ZIP, or URL**, and approve the local service and its read-only OpenCode access.
Open **Prompt Cache** from the flame icon in the right rail.
You can also show it in **Work Status**.

## Cache lifetimes

**Auto** estimates one hour for a Claude Agent main chat on included Claude subscription usage, and five minutes for Claude Agent subagents and direct Anthropic API chats.
Choose a different lifetime in the panel if your plan, usage credits or provider settings change that default.
Your selection is saved per provider.
For OpenAI and other providers with no usable default, Auto leaves the estimate unknown.

The extension interface does not expose OpenChamber’s model catalog or actual provider expiry timestamps.
This timer is an estimate based on your last prompt; background requests can refresh the actual cache without moving this timer.
The native Keep warm button and model-catalog integration are part of OpenChamber’s UI and are separate from this extension.

## Permissions

The local service reads the selected session and a bounded set of recent messages through OpenChamber’s approved OpenCode connection.
It returns dates and cache status to the panel, without returning prompt or reply text.
It never sends a model request, changes session settings or transmits data to an external service.

## Build from source

Run `bun install`, `bun run build`, `bun run check` and `bun run test` in this folder.
Use **Settings → Extensions** to add the folder during development.
