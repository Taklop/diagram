# Agent guide

Guidance for AI coding agents working in this repo. Read `README.md` for keys, features and how the code is laid out.

## Priorities

1. **Ease of use comes first.** A request usually means the current behaviour is getting in the way, so fix the cause properly rather than adding an option or workaround. Judge every change by how fast and smooth it makes creating and editing diagrams:
   - Fewest clicks and keystrokes for common actions. Add a keyboard shortcut where it helps, and list it in the README key table.
   - Controls appear where and when they're needed (selection toolbar, handles) and never cover what you're working on.
   - Sensible defaults, so things look right without adjusting them.
   - Works the same in light and dark themes, and in SVG/PNG export.
   - Try the change in the browser (`pnpm dev`) the way a user would, not only in tests.
2. **Keep it simple.** Write the smallest, plainest change that does the job well. Reuse the existing patterns (style flags on `Style`, `Editor` methods behind toolbar buttons, `ops.ts` for multi-item edits). No new abstractions, dependencies or options unless they're clearly needed.

## Workflow

- Checks: `pnpm check` (types) and `pnpm test` (vitest). Both must pass before committing.
- **Commit and push to `main` when a change is done**, unless the request says otherwise. Pushing to `main` deploys to GitHub Pages. Never force-push.
- Update the README when keys or user-visible behaviour change.
