# claude-setup

A 3D map of the skills, plugins and connections in this Claude Code setup, hosted on Vercel.

## How it updates

A Windows scheduled task (`claude-setup skill sync`) runs `scripts/sync.js` every 10 minutes. It scans the installed skills, rebuilds `public/data.js`, and commits and pushes only if the list changed. Vercel deploys each push.

- Check it worked: `sync.log` records every change, push and error.
- A new skill is filed once by Claude Haiku, which picks its gate, group and one-line description. The answer is saved in `data/placements.json` and reused, so ordinary runs make no model call. Calls use the Pro account in `.account/claude`.
- To correct a placement, edit its entry in `data/placements.json`; it is never asked again. To place a skill for good by hand, add it to `data/curated.json`.
- A skill goes under "Needs sorting" if Haiku can't be reached (retried next run) or gave no usable answer three times (needs a hand edit). `sync.log` records the reason.
- `data/builtin.json` lists skills that ship with Claude Code and have no file on disk, so the scan never removes them.
- Git repos and connectors in the Connected gate are curated by hand in `data/curated.json`, because a script can't see this session's connectors.

## Commands

- Test: `node --test scripts/sync.test.js`
- Run once: `node scripts/sync.js`
- Install the task: `powershell -ExecutionPolicy Bypass -File scripts/install-task.ps1`
- Remove the task: `Unregister-ScheduledTask -TaskName 'claude-setup skill sync'`
