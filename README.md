# diagram

A minimal diagram editor that runs entirely in the browser. Infinite canvas, a handful of shapes, arrows, snap to grid, groups, and JSON / SVG / PNG export. No server.

```
pnpm install
pnpm dev        # http://localhost:5173
pnpm test       # unit tests
pnpm check      # type check
pnpm build      # production build in dist/
```

## Keys

| Key | Action |
| --- | --- |
| V R O P C D W T A | Select, rectangle, ellipse, person, cylinder, document, window (box with a title bar), text, arrow |
| G | Snap to grid: 20 → 10 → 5 → off, remembered next time (hold Alt while dragging to place freely) |
| Enter / double-click | Edit label, or go inside a group. While typing, the toolbar's size, bold, mono and colour apply to the whole label and you keep typing |
| Esc | Leave the group / clear selection |
| Tab / Shift+Tab | Next / previous item |
| Ctrl/⌘ G, Ctrl/⌘ Shift G | Group, ungroup (with several groups or groups inside groups selected, the toolbar's Ungroup all frees everything) |
| ] / [ | Forward / backward within the current level |
| Shift+] / Shift+[ | Front / back of the current level |
| Alt+A C D / W M S | Align left, centre, right / top, middle, bottom |
| Alt+H / Alt+V | Space evenly across / down |
| Arrows (Shift) | Nudge 1px (one grid step) |
| Ctrl/⌘ Z, Shift Z, D, C, V, A | Undo, redo, duplicate, copy, paste, select all |
| Ctrl/⌘ S | Save changes to the JSON file you imported or exported (asks for a name the first time) |
| Ctrl Alt C | Copy the selection (or everything) to the clipboard: P or Enter for a 2× PNG, S for SVG |
| Ctrl/⌘ Shift . / Ctrl/⌘ Shift , | Text size up / down (S, M, L, XL) |
| Ctrl/⌘ B | Regular / bold text |
| Ctrl/⌘ + drag a resize handle | Resize keeping the proportions (shapes and whole groups) |
| Drag the bar on an elbow or U arrow's segment | Slide that segment to route round things; pick the route again to reset it |
| Ctrl/⌘ + drag an arrow end | Place it exactly: no grid, no attaching to shapes |
| Ctrl/⌘ 0, Shift+1 | 100% zoom, fit everything |

Pan with Space-drag, the middle mouse button or scrolling; zoom with Ctrl/⌘ + scroll or pinch.

Text is Roboto. The selection toolbar sets the text size (S, M, L, XL), regular or bold, and Roboto Mono; makes shapes outline only (no fill, and only the outline is clickable, so items inside stay selectable); sets rectangle corner radii (none, S, M, L) for all corners or the ones you pick; and routes arrows straight, elbowed, or as a U round one side (←, →, ↑, ↓), for arrows that leave and re-enter on the same side. The sun/moon button switches between the light and dark theme; the dark theme shows the same colours with their lightness flipped, and SVG/PNG exports use the theme you're in.

Every export (JSON, SVG, PNG) asks for a file name: Chrome and Edge show the save dialog, other browsers a name prompt. After importing or exporting a JSON file, the top bar shows its name, and a Save changes button appears whenever the diagram differs from what's in the file. In Chrome and Edge it writes straight back to that file; other browsers can't write to files, so it downloads the file again under the same name. Dropping a JSON file on the canvas imports it too.

Export ▸ SVG / PNG saves everything; with something selected, the menu also offers SVG and PNG of just the selection (cropped to it, suggested name `…-selection`). Copy PNG / Copy SVG (everything, or the selection) put the same image on the clipboard instead, ready to paste into a document or chat. Copy SVG puts the markup on the clipboard as text, and as an SVG image where the browser supports it.

## How it's built

- `src/model.ts`: items and the store. Every edit replaces the item object, so undo keeps the old one. Each item has a `parentId` and an `order` among its siblings, so ordering works inside a group and for the group as a whole.
- `src/spatial.ts`: an R-tree (`rbush`) of every shape and arrow, used for drawing only what's on screen, hit testing and snapping.
- `src/render.ts`: Canvas 2D. One canvas for the diagram, one above it for selection and guides. It only draws when something changed; zoomed far out it draws plain boxes and lines in batches.
- `src/theme.ts`: light and dark theme colours, and how item colours are shown in the dark theme.
- `src/editor.ts`, `src/input.ts`: commands and pointer/keyboard handling.
- `src/ui/`: Svelte 5 components for the dock, selection toolbar, top bar and zoom. The diagram itself never goes into Svelte state.

## Performance check

Open `/?bench=10000` for 10,000 shapes plus about 9,900 arrows (not saved). The frame time shows next to the zoom control, and `window.diagram` exposes the editor for scripted measurements.
