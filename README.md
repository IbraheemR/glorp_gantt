# glorp_gantt

### ▶ [Open the app: ibraheemrodrigues.com/glorp_gantt](https://www.ibraheemrodrigues.com/glorp_gantt/)

![glorp_gantt showing the example Rover Mk2 project](docs/banner.png)

A compact Gantt chart editor for power users. The whole app is one HTML file. It has no server, no build step and no dependencies. Project files are plain JSON that you open from and save to your own disk.

It was built for planning a Formula Student car build, as a lighter replacement for ProjectLibre.

## Running it

Use the hosted copy at **https://www.ibraheemrodrigues.com/glorp_gantt/**. Nothing is uploaded: your projects stay on your own disk and in your browser.

To run it locally, open `index.html` in a browser, either directly from disk or through a static server such as VS Code Live Server. The hosted and local copies each keep their own browser storage.

In Edge or Chrome you can install the hosted app as a standalone app (Edge: ⋯ → Apps → Install this site as an app) and pin it to the taskbar.

To try it out, use File → Open on [examples/rover.gantt.json](examples/rover.gantt.json), the project in the screenshot above. It shows nested groups, milestones, a holiday shutdown, 24h procurement, WIP flags and two Goal paths.

- **Chrome / Edge:** Save writes straight over the file you opened. The app remembers that file across reloads; the first save after a reload asks you to allow access again.
- **Firefox:** pages can't overwrite files on disk, so Save downloads a copy. Set Firefox to "Always ask where to save files" to get a save dialog you can point at the original file.

Your work is also kept in the browser's local storage after every change, saved or not, along with the undo history.

## Features

**Table** (left): drag handle, ID, Name, Start, SNET, Pred, Dur, WIP, 24h and Goal columns. Rows are 20px.

- Edit any cell in place. Enter or ↑/↓ commits and moves; Esc reverts. Typing in the blank last row adds a task.
- **Start** shows the scheduled start. New tasks have no start date of their own, so they are driven by their predecessors only (or by the project start if they have none).
- **SNET** (start no earlier than) is ticked when the task has its own start date, which then acts as a floor. Typing a date into Start ticks it. Ticking it pins the start at the date shown, and unticking it clears the date. The ▲/▼ arrows in the Start cell move the start a day later or earlier (skipping non-working days unless the task is 24h) and tick SNET.
- **Pred** takes comma-separated IDs. Links are finish-to-start with no lag. IDs renumber when rows move, and loops are rejected.
- **Dur** is in working days. 0 days makes a milestone (diamond).
- **24h** tasks run straight through non-working periods (e.g. procurement lead times).
- **WIP** is a flag for your own tracking and filtering.
- **Goal** highlights the chain of tasks driving that task's finish, in its own colour. The checkbox shows the colour, so the table doubles as a legend.
- **Indent / outdent** works like ProjectLibre: a parent becomes a group spanning its children. Groups can be predecessors, and a group's predecessors also hold back its children. Groups expand and collapse with ▾/▸.

**Chart** (right): a canvas with the date header, task bars, group bars, milestones and dependency arrows. Arrows are routed so they don't overlap, using the fewest bends they can. Non-working periods are shaded grey, today is shaded light red, and an active date-range filter is shaded green. Clicking a row on the chart selects it.

**Project settings** (File → Project Settings): project start date and named non-working periods (holidays, shutdowns).

**Filters** (View menu): critical/goal paths, date-range overlap (defaults to today through the next 7 days), WIP, 24h and Goal. Filters combine, and a bar at the bottom shows the active ones with a Clear button.

**Export** (File → Export SVG / Export PDF) saves the chart as it's currently shown (filters and collapsed groups apply) as one page. A ribbon at the top lists the file name, project start and finish, task count, export date, non-working periods and any active filter. The PDF is a single vector page sized to fit, scaled so each row is 7mm tall. It uses the PDF's built-in Helvetica, so characters outside Western European text show as `?`.

**Edit → Sort by Start (Flow)** reorders rows so bars run down the chart in date order, without breaking up any group.

## Keyboard

| Keys | Action |
|---|---|
| Ctrl+O / Ctrl+S / Ctrl+Shift+S | Open / Save / Save As |
| Ctrl+Z | Undo (up to 200 steps, kept across reloads) |
| Ctrl+I / Ctrl+Del | Insert / delete task |
| Ctrl+] / Ctrl+[ | Indent / outdent |
| Ctrl+↑ / Ctrl+↓ | Move selected tasks past their neighbouring sibling |
| Alt+F / Alt+E / Alt+V | Open a menu; then press the underlined letter |

Click the ID column to select rows (Shift for a range, Ctrl to toggle). Drag the ↕ handle to move the selected tasks with their subtasks.

## File format

```json
{
 "version": 1,
 "project": { "start": "2026-10-26", "hol": [{ "name": "Xmas", "from": "2026-12-12", "to": "2027-01-24" }] },
 "tasks": [
  { "id": 1, "name": "Design", "start": "2026-10-26", "dur": 10, "preds": [], "lvl": 0, "wip": false, "h24": false, "goal": false }
 ]
}
```

Tasks are stored in display order. `lvl` is the outline depth, and the hierarchy comes from the order plus `lvl`. `start` may be `""` (blank). Collapsed groups, filters and undo history are browser-only and never saved in the file.
