[![Image preview](https://cdn-live.warthunder.com/uploads/2a/25/71/7dc7a3524f52ae7f1d1bc0a7d31f9e0610_mq/preview.jpg "Drawing by @kiyasha81")](https://live.warthunder.com/post/1199094/en/)

# WT Reticle Studio: War Thunder `.blk` Custom Sight & Art Editor

**WT Reticle Studio** is a zero-install, browser-based vector editor and auto-tracing studio for creating custom **War Thunder** tank sights (`.blk`), drawing custom artwork over existing sights (including modern dynamic HUD presets), and converting reference images or line art into War Thunder reticle geometry.

Built in compliance with the official [War Thunder CDK Custom Sight Specification](https://wiki.warthunder.com/cdk/creation_sight).

---

## Table of Contents

1. [Quick Start & Launching](#1-quick-start--launching)
2. [Project Files & the `sights/` Example Folder](#2-project-files--the-sights-example-folder)
3. [Top Bar, Viewport Stage Bar, Canvas & Floating HUD](#3-top-bar-viewport-stage-bar-canvas--floating-hud)
4. [Left Toolbar: All 13 Tools & Quick Selection Actions](#4-left-toolbar-all-13-tools--quick-selection-actions)
5. [Right Inspector: Complete Panel-by-Panel Reference](#5-right-inspector-complete-panel-by-panel-reference)
   - [Panel 1: Drawing & Grid Options](#panel-1-drawing--grid-options)
   - [Panel 2: Circular Rangefinder (Radial)](#panel-2-circular-rangefinder-radial)
   - [Panel 3: Tank Sight Preset (HUD)](#panel-3-tank-sight-preset-hud)
   - [Panel 4: Ref Image & Auto-Draw](#panel-4-ref-image--auto-draw)
   - [Panel 5: Reticle Layers & Static Base](#panel-5-reticle-layers--static-base)
   - [Panel 6: Selection & CAD](#panel-6-selection--cad)
   - [Panel 7: Sight Global Settings (CDK)](#panel-7-sight-global-settings-cdk)
6. [Complete Keyboard & Mouse Shortcuts](#6-complete-keyboard--mouse-shortcuts)
7. [Step-by-Step Workflows](#7-step-by-step-workflows)
8. [How to Install Your `.blk` Sight & HUD Preset in War Thunder](#8-how-to-install-your-blk-sight--hud-preset-in-war-thunder)
9. [Troubleshooting](#9-troubleshooting)
10. [License](#license)

---

## 1. Quick Start & Launching

The live web app is hosted **[here](https://joshua-cislini.github.io/WT-Sight-Editor/)** on GitHub Pages.

You can also run it locally on your own machine: no Node.js, Python, compiler, or server installation is required.

### Option A: Windows Launcher with Automatic `sights/` Folder Sync (Recommended)
Double-click **`Start-ReticleStudio.bat`**.
- Runs `sync-sights.ps1 -OpenBrowser -Watch` in the background and opens `index.html` in your default browser.
- Every ~1 second, the PowerShell watcher checks the `sights/` folder (including subfolders). Whenever you add, edit, or delete a `.blk` file in `sights/`, it regenerates `presets.js` and the app automatically hot-reloads the `sights/` dropdown within ~2.5 seconds (and on window focus) without losing your current work.

### Option B: Direct Browser Launch (`index.html`)
Double-click **`index.html`** directly in Chrome, Edge, Brave, Firefox, or Opera.
- All bundled sights from `presets.js` and the built-in `Default Sight` are available immediately.
- If you want live disk folder access without running the batch file, click **`Link sights/`** in the top bar (see below).

### Option C: Online / GitHub Pages Hosting
Because the editor runs 100% client-side in HTML5/CSS/JS, you can host the folder directly on **GitHub Pages** (an empty `.nojekyll` file is already included so static files are served directly).
- Reference images and `.blk` files stay strictly on the visitor's computer and are never uploaded anywhere.
- When accessed over `http://` or `https://`, `index.html` automatically appends a cache-busting query timestamp (`?v=<timestamp>`) to `styles.css`, `presets.js`, `blk-parser.js`, `color-dots-engine.js`, `ballistic-gen.js`, and `app.js` so visitors always receive the latest version on a normal refresh. *(Note: run `sync-sights.ps1` before pushing if you add new files inside `sights/`).*

---

## 2. Project Files & the `sights/` Example Folder

| File / Folder | Purpose |
| :--- | :--- |
| **`index.html`** | Studio layout (top bar, viewport stage bar, left toolbar with bottom Perf toggle, center canvas with top-left Active Tool Options widget, bottom-left telemetry overlay & floating HUD, right inspector panels, Raw `.blk` & Quick Guide modals) and web cache-busting loader. |
| **`styles.css`** | Dark optical-instrument stylesheet (`Geist` & `Geist Mono`, CSS token architecture, tabular numeric styling, and responsive narrow-viewport layout). |
| **`app.js`** | Multi-tier GPU-composited Canvas 2D engine (overscanned vector cache + persistent selection layer + flattened scene cache), TypedArray geometry cache, spatial hash grid for snapping/hit-testing/erasing, toggleable **`Perf`** telemetry overlay, 13 drawing/CAD tools (including Region Shade & Fill and Precision Slice Eraser), Sight Optimizer, Multi-Mode Image Auto-Tracer & Color Dot Mosaic controller, undo/redo history, compact `localStorage` autosave recovery, 4K PNG exporter, `.zip` `UserSights/` packager, and folder linking. |
| **`ballistic-gen.js`** | Clean-room point-mass exterior ballistics solver (RK4 quadratic air drag & zero-drag parabolic model) and procedural generator for stadiametric funnels, moving-target lead ladders, ballistic drop ladders, and linear-scroll `moveRadial` rangefinders. |
| **`color-dots-engine.js`** | Clean-room 3-phase residual-error circle-packing optimizer (`undercoat` variance quadtree, `refine` error-tournament tile search + coordinate pattern search, and `silhouette` alpha sealing) plus calibrated `WT_TEXT_METRICS` for War Thunder `symbols_skyquake.ttf` glyphs (`┒`, `┪`, `┃`). |
| **`color-dots-worker.js`** | Background Web Worker wrapper for `color-dots-engine.js` over HTTP(S) (automatically falls back to frame-chunked main-thread execution on `file://`). |
| **`blk-parser.js`** | Fast zero-overhead War Thunder `.blk` parser, static sight/HUD geometry synthesizer, per-text `color:c` / `highlight:b=no` support, and dual-format serializer (classic custom sights and `tank_sight_presets` HUD files). |
| **`presets.js`** | Pre-bundled JavaScript catalog containing all `.blk` sights discovered in `sights/` plus the built-in `Default Sight`. |
| **`sights/`** | Live library folder containing example `.blk` sights (vector art sights and preset examples). Any `.blk` file placed here is automatically discovered. |
| **`sync-sights.ps1`** | PowerShell script that scans `sights/` recursively, bundles sights into `presets.js`, and watches for file changes when `-Watch` is passed. |
| **`Start-ReticleStudio.bat`** | One-click Windows launcher that opens the editor and starts the `sync-sights.ps1` watcher. |
| **`.nojekyll`** | Tells GitHub Pages to serve files as static assets without Jekyll processing. |
| **`README.md` / `LICENSE`** | Full documentation and MIT License file. |

### How the `sights/` Example Folder Works
- The `sights/` folder includes ready-to-use example `.blk` sights plus a built-in `Default Sight`.
- **Tank Sight HUD Presets (`tank_sight_presets/*.blk`)**: Modern War Thunder preset files define `crosshair:t="..."`, per-optic reticle colors (`Day`, `Illum`, `NVG`, `Thermal`), `reticle` overrides, `shotDistScaleOffset:i`, and 1920x1080 HUD widget blocks (`rangefinder`, `turret`, `fov`, `gunReady`, `bulletType`) without embedding raw vector shapes. Opening one switches automatically into **HUD Preset** mode so you can drag widgets directly on the canvas, preview any custom `.blk` sight referenced by `crosshair:t` underneath, and export clean `tank_sight_presets` `.blk` files without unwanted `drawLines` or `matchExpClass` blocks.
- **Classic Static Crosshair Synthesis & `Overlay .blk`**: Classic presets with no `drawLines` (such as `Default Sight` or `ariete`) automatically synthesize static lines onto the **Base Layer** so you can trace or draw artwork right over them, and using **Overlay .blk** on a HUD preset similarly generates wireframe guides in the Base Layer.

---

## 3. Top Bar, Viewport Stage Bar, Canvas & Floating HUD

### Top Header Bar
- **Brand Mark & Active File Pill (`#activeFileName`)**: Displays the filename of the currently loaded/edited sight.
- **`sights/` Dropdown**: Selects and loads any sight from `sights/`, uploaded files, or `Default Sight` into the workspace.
- **Rescan Button**: Manually triggers an immediate rescan of any linked folder handle and reloads `presets.js`.
- **`Link sights/`**: Opens a native directory picker (`showDirectoryPicker`, with a folder `<input>` fallback) so you can point your browser directly at your local `sights/` folder (or directly at War Thunder's `UserSights` folder) for live discovery without the `.bat` watcher. When linked cleanly, the button updates to `<folder>/ Linked`.
- **`Blank`**: Creates a completely blank custom sight (`custom_sight.blk`) with central lines, distance ticks, range readout, HUD overlays, and range preview turned off (while keeping the sight mask on and preserving your grid and drawing visualization settings), resets history, and centers the view.
- **`Open .blk`**: Opens a `.blk` or `.txt` file from disk, adds it to the dropdown catalog, and replaces the current workspace document.
- **`Overlay .blk`**: Opens a `.blk` or `.txt` file and imports its shapes into the **Base Layer** on top of your current work (appending or replacing the Base Layer depending on the `Overlay:` selector in Panel 5) while keeping your Drawn Art intact.
- **`Ref Image`**: Loads a reference image (`PNG`, `JPG`, `WebP`, `SVG`, etc.) onto the canvas behind your reticle shapes for manual tracing or automatic vectorization.
  - **Drag & Drop Anywhere**: Drag and drop a `.blk` file or an image directly onto the browser window. Dropping a single `.blk` opens it; dropping multiple `.blk` files adds all of them into the `sights/` dropdown and opens the first one; dropping an image loads it as the reference image.
- **`PNG`**: Renders the current canvas (in whichever preview mode and zoom level is currently active) and downloads `<sight_name>_preview.png`. Hold **`Shift+Click` on `PNG`** to render an exact offscreen **4K (`3840x2160`) 16:9** screenshot cleanly framed on the sight viewport.
- **Non-Blocking Autosave Recovery Banner**: Automatically snapshots edits to `localStorage` in a compact format and displays a top **Restore / Dismiss** recovery banner if an unsaved session is present on reload.
- **`Raw .blk`**: Opens the **Raw War Thunder `.blk` Source** modal displaying the live serialized `.blk` text, line count, and KB size:
  - **Target Switcher**: Switch between **`Reticle (_reticle.blk, all_tanks / <tank>)`** and **`HUD Preset (_preset.blk, tank_sight_presets)`**.
  - **Editable Textarea**: Inspect or manually edit raw `.blk` code directly.
  - **`Copy to Clipboard`**: Copies the serialized `.blk` text to your clipboard.
  - **`Download This .blk`** / **`Download Both (_reticle + _preset)`**: Downloads the active textarea as `<sight_name>.blk` (with spaces replaced by `_`) or exports both companion files at once.
  - **`Apply Changes to Canvas`**: Re-parses your edited raw `.blk` text and updates the canvas immediately.
- **`Guide`**: Opens an in-app quick-reference help modal summarizing key workflows and War Thunder setup.
- **`Save .blk`**: Primary save action (`Ctrl+S`). Automatically adapts based on document contents:
  - **Both Reticle & HUD Preset Present**: Exports **both** cleanly separated files at once: `<filename>_reticle.blk` (for `UserSights/all_tanks/` or `<tank-ID>/`) and `<filename>_preset.blk` (for `UserSights/tank_sight_presets/`, with `crosshair:t="<filename>_reticle"` pre-linked).
  - **Reticle Only**: Saves only `<filename>_reticle.blk`.
  - **HUD Preset Only**: Saves only `<filename>_preset.blk`.
  - Hovering reveals tooltip guidance on which files will be produced; dedicated single-mode export buttons remain available in Panel 3.

### Viewport Stage Bar
Positioned directly above the canvas stage for rapid optic inspection without leaving the viewport:
- **Undo / Redo (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`)**: Steps backward or forward through history (up to **50 states**, automatically scaled to **25** above 5,000 primitives and **15** above 15,000 primitives to keep large files responsive).
- **`Range Preview`**: Opens the floating **Rangefinder & Circular Dial Simulator** bar at the bottom of the canvas so you can scrub (`0–3200 m`, configurable **`Max`** up to `10,000 m`), auto-play, choose shell velocities, simulate optic zoom (`0.50x–3.50x`), trigger **`RF / Reload`** (live laser rangefinding progress bar + gun reload countdown), and watch circular rangefinders (`radial:b=yes`, `ballistics`, `moveRadial:b=yes`) and range ladders animate live.
- **6 Optic Preview Modes (`Day` / `Illum` / `Thermal` / `NVG` / `CAD` / `Motion`)**:
  - **`Day`**: Daytime olive optic field using `Day Color` (`crosshairColor`), with live swatch preview.
  - **`Illum`**: Night/dark optic view using `Illum Color` (`crosshairLightColor`), with live swatch preview.
  - **`Thermal`**: Thermal gunner sight preview honoring `Thermal Color` (`crosshairThermalColor`) and each HUD widget's `thermalColor` / `thermalTextColor`.
  - **`NVG`**: Night-vision optic preview honoring `NVG Color` (`crosshairNvColor`) and each HUD widget's `nvColor` / `nightVisionTextColor`.
  - **`CAD`**: High-contrast dark slate blueprint view for crisp precision editing.
  - **`Motion`**: Color-codes elements by range-adjustment behavior: **Static** (`#e2e8f0`), **Vertical `move:b`** (`#38bdf8`), and **Radial `moveRadial:b` / `radial:b`** (`#f59e0b`).
- **Live Legends**: Inline **Motion Legend** (`Static / Vertical / Radial` counts) and **Layer Legend** (`Base / Drawn` counts when **Color Layers** is active).

### Center Canvas Viewport, Floating Widgets & Performance Telemetry
- **16:9 In-Game Screen Frame**: The canvas draws the exact **16:9 in-game screen boundaries** (`Y` from `-0.5` to `+0.5`, `X` from `-0.8889` to `+0.8889`). When **`Sight Mask`** is enabled, the 16:9 frame uses a radial optic gradient and `2px` border; when disabled, the background fills the viewport with a subtle `1.5px` 16:9 guide frame.
- **Top-Left Active Tool Options Widget**: Floating, collapsible panel positioned beside the left toolbar in the top-left corner of the viewport, dynamically showing options for the currently selected tool (and automatically hiding for tools with no extra options such as `Line`, `Polyline`, `Polygon`, `Text`, or `Pan`).
- **Top-Right Context Hint Pill**: Dynamically displays contextual tips, mouse actions, and modifier keys for whichever tool is active.
- **Bottom Viewport HUD**:
  - **`X` / `Y` Readout**: Live War Thunder canvas coordinates of your cursor (snapped coordinates when snapping is active).
  - **View Tilt (`↺` / `0°` / `↻`, or `[` / `]` / `Alt+0`)**: Tilts the viewport camera visually in 15° steps without modifying underlying `.blk` coordinates.
  - **`-` / `Zoom %` / `+` / `Fit` / `Origin`**: Zoom around the viewport center (mouse wheel zooms toward the cursor), auto-frame all geometry with **`Fit`**, or reset to `(0, 0)` with **`Origin`**.
  - **`L | Q | C | T` Counter**: Live count of Lines, Quads, Circles, and Texts in the document.
- **Performance Telemetry Overlay** *(bottom-left corner of viewport beside the toolbar Perf button when active)*:
  - Toggled by the **Performance Telemetry** button pinned at the bottom of the left toolbar (consumes zero idle CPU/timer overhead when turned off).
  - **FPS & Render Path**: Rolling `requestAnimationFrame` FPS (color-coded green / amber / red) alongside the active compositor path (`Direct GPU` during pan/zoom/transform drags, `Scene Rebuild`, or `Scene Blit`).
  - **Frame**: Last `render()` execution time and peak frame spike (`ms`).
  - **Vec Cache & Sel Layer**: Cache `HIT` vs `BAKE <ms>` status, bake counters, and full-document (`full`) vs tiled (`tile`) coverage for the split background and selected-shape GPU layers.
  - **Primitives, Canvas & Memory**: Total/selected primitive counts, physical canvas pixel resolution and DPR, exact RGBA8 backing-store footprint across active offscreen canvases (`Canvas RAM`), and Chromium `JS Heap` usage (when exposed by `performance.memory`).

---

## 4. Left Toolbar: All 13 Tools & Quick Selection Actions

### Drawing & Editing Tools

| Key | Tool | Detailed Behavior & Modifiers |
| :---: | :--- | :--- |
| **`V`** | **Select / CAD Edit** | Click a shape to select it (`Shift+Click` toggles items in multi-selection). Drag empty canvas with **Box Marquee** or **Freehand Lasso** selection shape (`Shift+Drag` adds to selection), and filter selectable primitive types (`All Shapes`, `Lines`, `Quads`, `Circles`, `Texts / Dots`). Drag inside selected shapes to move them, drag amber **bounding-box corner handles** to scale (`Shift` locks uniform aspect ratio), drag the top **rotation handle** to rotate (`Shift` snaps to 15-degree increments), or drag cyan **vertex handles** on single selected lines/quads. **Double-click any line** to select its connected polyline chain; **double-click any text** to edit it. |
| **`L`** | **Line Segment** | Creates individual `drawLines` segments. Supports both **click-and-drag** (`>= 5px`) and **click-then-click** (short click sets start point, second click sets end point; press `Esc` to cancel). Hold **`Shift`** to snap angles to 15-degree increments. |
| **`P`** | **Polyline Chain** | Click to place a continuous chain of connected `drawLines` segments. Hold **`Shift`** to snap the next segment to 15-degree increments. **Double-click** or press **`Enter`** to finish (`Backspace` or **Right-Click** undoes the last point; `Esc` cancels). |
| **`S`** | **Smooth Curve / Spline** | Click control points to generate a smooth Catmull-Rom spline. Output can be smooth connected `drawLines` or a thick `drawQuads` ribbon (configured under **Active Tool Options**). Hold **`Shift`** for 15-degree segment angle snap; click the orange start dot (3+ points), **Double-click**, or press **`Enter`** to finish. |
| **`B`** | **Freehand Brush / Pen** | Click and drag freely to sketch. Automatically simplifies raw pointer jitter using Ramer-Douglas-Peucker simplification and outputs **Optimized Lines (`drawLines`)**, **Thick Ribbon (`drawQuads`)**, or **Filled Closed Shape (`drawQuads`)** with optional **Round Caps**. |
| **`Q`** | **Filled Quad / Polygon** | Click 3 or more vertices (convex or concave) and either **click the orange start dot**, **double-click**, or press **`Enter`** to automatically ear-clip triangulate the polygon into valid War Thunder `drawQuads`. |
| **`F`** | **Region Shade & Fill** | Click an enclosed viewport region (**Auto-Flood Region** with adjustable **Gap Bridge** perimeter closing) or trace a **Custom Polygon** to fill with **Parallel Shading (`drawLines`)**, **Cross-Grid (`drawLines`)**, **Solid Strips (`drawQuads`)**, or **Solid Fill (`drawQuads`)**, plus a **Sample Ref Tone → Spacing** eyedropper. |
| **`R`** | **Rectangle / Square** | Click and drag from one corner to the opposite corner. Hold **`Shift`** to constrain to a perfect square. Respects **Output Type** (`Outline (drawLines)` or `Filled (drawQuads)`). |
| **`C`** | **Circle / Arc** | Click center and drag outward to set radius. Respects **Output Type**: `Outline (drawLines)` (polygon arc), `Filled (drawQuads)` (filled fan/ring quads), or `Native WT Circle (drawCircles)` (single native WT circle/arc primitive). Supports custom **Circle Segs** and **Arc Angles**. |
| **`G`** | **Tactical Shape Stamp** | Click center and drag radius to stamp **Aiming Chevron (`^`)**, **Star**, **4-Point Sparkle**, **Regular Polygon (N-Gon)**, **Tactical Cross (`+`)**, **Heart**, or **Checkmark**. Hold **`Shift`** while dragging to rotate interactively. Outputs `drawLines` or filled `drawQuads` depending on **Output Type**. |
| **`T`** | **Text / Sight Glyph / Font Vector** | Click anywhere on the canvas to open the **War Thunder Text Element** popover with mode switching (**WT Native Text**, **Vectorized Lines (`drawLines`)**, or **Vectorized Quads (`drawQuads`)**), one-click sight glyph insertion (**`┒`** solid circle, **`┪`** thick bar, **`┃`** vertical bar), font/bold selection for vectorized glyphs, **Size** (`0.01–20`), **Align**, and custom per-text **RGBA Override (`color:c`)** + **Canvas Eyedropper (`Pick`)**. |
| **`E`** | **Eraser** | Spatial-indexed capsule eraser supporting **Precision Slice** (analytically cuts intersecting `drawLines` and splits `drawQuads` cleanly around the capsule while deleting touched circles/texts) or **Delete Whole** mode, with a **Target** filter (`All Shapes`, `Lines`, `Quads`, `Circles`, `Texts / Dots`) and adjustable **Brush Radius**. |
| **`H`** | **Pan Viewport** | Drag to pan around the canvas using the overscanned GPU vector cache. You can also pan temporarily from *any* tool by holding **`Spacebar` + Left-Drag** or **Middle-Mouse Drag**. |

### Left Toolbar Bottom Quick Actions & Telemetry Toggle
- **`Duplicate` (`Ctrl+D`)**: Clones selected shapes onto the **Drawn** layer shifted by `(+0.015, +0.015)`.
- **`Flip H`**: Mirrors selected unlocked shapes horizontally around the selection's bounding-box center.
- **`Flip V`**: Mirrors selected unlocked shapes vertically around the selection's bounding-box center.
- **`Mirror-Copy Across X=0`**: Creates mirrored clones of the selection across the vertical center axis (`X = 0`).
- **`Delete` (`Del / Backspace`)**: Deletes all selected unlocked shapes.
- **`Performance Telemetry` (Bottom Footer Button)**: Pinned at the bottom of the left toolbar; toggles the **Performance Telemetry** widget in the bottom-left corner of the viewport right beside it.

---

## 5. Right Inspector: Complete Panel-by-Panel Reference

### Panel 1: Drawing & Grid Options
- **Top Toggle Chips**:
  - **`Mirror X`**: Mirrors every newly drawn line, quad, circle, stamp, or text horizontally across `X = 0` (displays a vertical guide line when active).
  - **`Mirror Y`**: Mirrors every newly drawn shape vertically across `Y = 0` (displays a horizontal guide line when active). Combined with `Mirror X`, draws 4-way quadrant symmetry.
  - **`Snap Grid`**: Snaps pointer coordinates to intersections of the current **Grid Step**.
  - **`Snap Vertex`**: Magnetically snaps pointer and dragged vertices to nearby existing shape endpoints and corners (`11px` snap radius via spatial hash grid; ignores the vertex's own shape when dragging an endpoint).
  - **`Show Grid`**: Displays/hides the background coordinate grid and `X=0` / `Y=0` axes.
  - **`Color Layers`**: Color-codes shapes by layer (`Base Layer` = Cyan `#38bdf8`, `Drawn Layer` = Emerald `#34d399`, `Selected` = Amber `#f59e0b`) regardless of preview mode so you can easily tell layers apart while editing.
  - **`Color Motion`**: Color-codes shapes by motion type (**Static** vs **Vertical `move:b`** vs **Radial `moveRadial:b`**) in any preview mode and displays the live motion legend.
  - **`Contrast Halo`**: Draws a subtle contrasting dark/light halo behind vector lines, quads, circles, and text so fine details stay crisp against bright optics or reference images.
- **`Grid Step`**: Coordinate spacing of major grid lines (`0.001` to `10`, default `0.025`; automatically doubles visually when zoomed out so grid lines stay uncluttered).
- **`Ticks`**: Toggles preview rendering of War Thunder's dynamic `crosshair_distances` tick marks and labels on canvas.
- **`Draw: move:b / mils / radial`**: Sets default CDK flags attached to drawn shapes: **`move:b`** (vertical ballistic drop tracking; mutually exclusive with `radial`), **`mils`** (`thousandth:b=true`), and **`radial`** (`moveRadial:b=yes`; mutually exclusive with `move:b`).
- **Active Tool Options Widget** *(floating in the top-left corner of the viewport beside the toolbar; shows controls relevant to the active tool)*:
  - **Select (`V`)**:
    - **`Selection Shape`**: Switch empty-canvas drag selection between **`Box Marquee`** and **`Freehand Lasso`**.
    - **`Filter`**: Restricts click, box marquee/lasso, and `Ctrl+A` selection to **`All Shapes`**, **`Lines Only`**, **`Quads Only`**, **`Circles Only`**, or **`Texts / Dots Only`**.
  - **Freehand (`B`)**:
    - **`Brush Output`**: `Optimized Lines (drawLines)`, `Thick Ribbon (drawQuads)`, or `Filled Closed Shape (drawQuads)`.
    - **`Smoothing`**: Ramer-Douglas-Peucker simplification tolerance (`0.0001` to `0.01`, default `0.0012`).
    - **`Stabilizer`**: Lazy-mouse stroke stabilization (`0%` to `90%`, default `35%`) with a live tension guide to smooth hand jitter while drawing.
    - **`Thickness`** *(when `Thick Ribbon` is selected)*: World width of generated miter-joined quad strips (`0.001` to `0.03`, default `0.0040`).
    - **`Taper Ends`** *(when `Thick Ribbon` is selected)*: Smoothly tapers ribbon thickness at stroke start and end using arc-length weighting.
    - **`Round Caps`** *(when `Thick Ribbon` is selected)*: Caps both ends of quad ribbons with smooth semicircular tips.
  - **Polyline (`P`) / Spline (`S`) / Polygon (`Q`)**:
    - Click consecutive points (`Shift` snaps 15° angles on Polyline/Spline); press **`Backspace`** or **Right-Click** to undo the last placed point.
    - Click the **orange starting point** on **`Spline (S)`** or **`Polygon (Q)`** (with 3+ points) to snap shut into a seamless closed Catmull-Rom loop or filled polygon (`drawQuads`).
    - **Spline (`S`) Options**:
      - **`Curve Output`**: `Smooth Lines (drawLines)` or `Thick Ribbon (drawQuads)` (shows `Thickness` slider).
      - **`Smoothness`**: Number of subdivided segments per control-point span (`4` to `32`, default `12`).
  - **Region Shade & Fill (`F`)**:
    - **`Input`**: **`Auto-Flood Region`** flood-fills the viewport wall mask inside existing shapes; **`Custom Polygon`** lets you trace an arbitrary region boundary.
    - **`Output`**: **`Parallel Shading (drawLines)`**, **`Cross-Grid (drawLines)`**, **`Solid Strips (drawQuads)`**, or **`Solid Fill (drawQuads)`**.
    - **`Angle`**, **`Spacing`**, **`Band Width`**, **`Gap Bridge`** (`1–6px`), and **`Sample Ref Tone → Spacing`** eyedropper.
  - **Rect (`R`) / Circle (`C`) / Shape (`G`)**:
    - **`Output Type`**: `Outline (drawLines)`, `Filled (drawQuads)`, or `Native WT Circle (drawCircles)` (enabled when Circle tool is active).
    - **`Circle Segs`** *(Circle outline/filled)*: Polygon segment count around a full 360-degree circle (`6` to `128`, default `36`).
    - **`Arc Angles`** *(Circle tool)*: Start and End angle in degrees (`0` to `360`).
  - **Tactical Stamp (`G`)**:
    - **`Stamp Shape`**: `Aiming Chevron (^)`, `Star`, `4-Point Sparkle`, `Regular Polygon (N-Gon)`, `Tactical Cross (+)`, `Heart`, or `Checkmark`.
    - **`Points / Sides`**: Number of star points or polygon sides (`3` to `24`, default `5`).
    - **`Inner Ratio`**: Inner-to-outer radius ratio for Stars, Chevrons, and Cross arm thickness (`0.15` to `0.85`, default `0.45`).
  - **Eraser (`E`)**:
    - **`Mode`**: **`Precision Slice`** (analytically cuts lines & splits quads around the eraser path) or **`Delete Whole`**.
    - **`Target`**: Filter which primitive types can be erased (`All Shapes`, `Lines`, `Quads`, `Circles`, `Texts / Dots`).
    - **`Brush Radius`**: Screen-space cursor radius in pixels (`4px` to `60px`, default `16px`).

---

### Panel 2: Circular Rangefinder (Radial)
Create and edit historical TZF-style or modern circular rotating rangefinder sights:
- **`Preview Circular Rangefinder`**: Opens and starts the **Range Preview** simulation bar so you can watch the circular dial rotate live.
- **Quick Radial Sight Builder (`Build`)**: Generates ready-to-use **`TZF 12a Panther (Dot Ring)`**, **`TZF 9b Tiger (Dual Arc)`**, or **`Modern Radial Tick Dial (All Tanks)`** sights with `ballistics { bullet { ... } }` or top-level `radial:b=yes` settings.
- **Scale Target (`Main Scale` or `Bullet #1..N`) + `Add Bullet` / `Remove`**: Switch between the top-level `crosshair_distances` ring and per-shell `ballistics { bullet { ... } }` rings.
- **Radial Options**: Toggle **`Circular (radial:b)`**, **`Dots (circleMode)`**, **`Clockwise (upward)`**, and **`Gun Corr.` (`applyCorrectionToGun`)**, and configure **`bulletType`**, **`Velocity (m/s)`**, **`Ring Radius`** (in `mils` or screen units), **`Angle / Stretch`**, **`Center X / Y` (`distancePos`)**, and **`Label Offset` (`textPos`)**.
- **Range Marks Generator**: Set **`Step`**, **`Max`**, and **`Labels`** interval and click **`Generate Distance Marks`** to populate `crosshair_distances`.
- **`Add Index Pointer`** & **`Bake to Editable Shapes`**: Drop a fixed 12 o'clock aiming triangle pointer or bake any native radial scale into individual editable `moveRadial:b=yes` vector primitives.

### Ballistic & Stadiametric Generator
Generate editable War Thunder reticle geometry (`thousandth:b=true`) from standard point-mass exterior ballistics (RK4 quadratic air drag or zero-drag parabolic model) and angular mil trigonometry:
- **4 Generator Modes**:
  - **`Stadiametric Funnel`**: Ballistic-drop width funnel (`move:b=true`), PSO-style target height curve, or standalone offset width funnel with configurable target Width / Length / Height (m), optional broadside length marks, and connecting curves.
  - **`Moving-Target Lead Ladder`**: Ballistic lead tree (range × speed) or horizontal lead ticks at a reference range with configurable target speed (km/h), optional 50% speed ticks, and connecting curves.
  - **`Ballistic Drop Ladder`**: Custom `move:b=true` drop ladder with **Horizontal Bars**, **Aiming Chevrons (`^`)**, **Range Dots (`drawCircles`)**, or **Open-Center Brackets**, plus optional center spine and impact velocity labels.
  - **`Linear-Scroll Rangefinder (moveRadial)`**: Distant-pivot linear-motion bracket scale (`moveRadial:b=yes`, `radialCenter` offset by `-50000` mils) calibrated so zeroing to range *R* translates each bracket cleanly into the static central aiming gate.
- **Shell Ballistics & Utilities**: 7 shell archetypes (`APFSDS`, `APDS`, `APCBC/APHE`, `HEAT-FS`, `HE`, `Low-Velocity Howitzer`, `Autocannon`), drag coefficient estimator (`caliber / mass / Cd → Compute k`), live 1000 m telemetry readout, **Replace Last** / **Undo Generated**, and **Preview in Range Sim**.

---

### Panel 3: Tank Sight Preset (HUD)
Full visual editor for War Thunder `UserSights/tank_sight_presets/*.blk` HUD preset files, built around War Thunder's two-file / two-folder architecture:
- **Two-File Export Mode (`Both Files (<name>_reticle.blk + <name>_preset.blk)`, `Reticle Only`, or `HUD Preset Only`)**: War Thunder ignores HUD blocks placed inside `UserSights/all_tanks/` (or `<tank-ID>/`) and ignores `drawLines` placed inside `UserSights/tank_sight_presets/`. Choose whether **`Save .blk`** exports both clean files at once (`<filename>_reticle.blk` + `<filename>_preset.blk` automatically linked via `crosshair:t="<filename>_reticle"`), or use **`Save Both`**, **`_reticle.blk`**, **`_preset.blk`**, or **`Bundle .zip`** to package ready-to-extract `UserSights/all_tanks/` and `UserSights/tank_sight_presets/` folders directly. The **`Raw .blk`** inspector also includes a target switcher (`Reticle (_reticle.blk)` vs `HUD Preset (_preset.blk)`) and **`Download Both`**.
- **Quick HUD Preset Templates (`Apply`)**: One-click templates for **`Pro Competitive HUD (All 5 Widgets)`** (Day/Thermal green, Illum/NVG red-orange, blue `gunReady`, aligned RF/Ready row, `reticle` overrides enabled) and **`Minimal Custom HUD (Default)`**.
- **Linked Reticle (`crosshair:t`) & Backdrop**:
  - Edit `crosshair:t="..."` (with autocomplete suggestions from classic sights in `sights/`) or click **`Load Backdrop .blk`** to preview any custom `.blk` reticle directly behind the HUD widgets with live **Range Preview** and **`reticle` overrides**.
  - **`Dist Offset` (`shotDistScaleOffset:i`)**: Shifts the ballistic distance scale horizontally.
- **Reticle Overrides (`reticle {}`)**: Enable `Include` and `overridden:b`, and adjust **`lineWidth:r`** (`lineW`) and **`fontSize:r`** (`fontS`) with live canvas scaling.
- **Live 1920x1080 HUD Overlay & Dragging (`Show HUD Overlay` / `Drag HUD`)**:
  - Displays all enabled HUD widgets interactively on canvas. With **`Drag HUD`** enabled and the Select (`V`) tool active, drag any positioned widget directly on the canvas with **smart center/widget alignment snap guides** (hold **`Shift`** to axis-lock, **`Alt`** to temporarily suppress snapping, or use **Arrow Keys** / **`Shift+Arrow`** to nudge by `1px` / `10px`).
- **5-Widget Inspector (`RF` / `Turret` / `FOV` / `Ready` / `Ammo`)**:
  - Toggle **`Block`** (include/exclude block on export) and **`Visible`** (`visible:b`) per widget.
  - Edit 1920x1080 **`HUD X / Y`** coordinates with **`X=960`**, **`Y=540`**, **`Mirror X`**, and **`Align RF/Ready`** quick alignment buttons, plus **`textSize:i`** and **`font:t`**.
  - Widget-specific properties: **`rangefinder`** progress bar (`progressColor:c`, `progressBackgroundColor:c`), **`gunReady`** (`gunReadyMarkVisible:b`, `gunReadyReloadCountdownVisible:b`), and **`bulletType`** (`isShortName:b`).
  - **4-Mode Per-Widget Palette (`Day` / `Illum` / `NVG` / `Thermal`)**: Customize foreground (`textColor` / `color`) and background (`bgColor`) RGBA colors independently for every optic mode, with **`Day to Modes`**, **`Apply to All`**, and **`Match Reticle`** utilities.

---

### Panel 4: Ref Image & Auto-Draw
- **Image Loading & Placement**:
  - **`Load Image`**: Browse and load any `PNG`, `JPG`, `WebP`, or `SVG`.
  - **`Sample Art`**: Generates a built-in high-contrast 512x512 line-art crosshair/emblem test image so you can try Auto-Draw immediately without uploading a file.
  - **`Remove`**: Clears the loaded reference image and its live trace preview.
  - **`Show`**: Shows/hides the reference image on canvas without removing it.
  - **`Move / Resize Image Directly on Canvas`**: Displays interactive cyan corner scale handles, a center drag handle, and a top rotation handle (`Shift` snaps to 15-degree steps) directly on the reference image so you can align it over the sight visually.
  - **`Opacity`**: Image transparency (`0%` to `100%`, default `45%`).
  - **`Size`**: Reference image world height (`0.05` to `1.6` slider, or exact numeric input `0.01` to `5`, default `0.45`).
  - **`Offset X / Y`**: Exact `(X, Y)` center coordinates of the reference image.
  - **`Rotation`**: Exact angle in degrees (`-180°` to `+180°`).
  - **`Reset Pos`**: Resets position to `(0, 0)`, rotation to `0°`, and size to `0.45`.
  - **`Fit Sight`**: Resets position/rotation and scales the image to `0.90` world height (filling most of the `16:9` viewport height).
  - **`Import .svg`**: Parses `.svg` vector files directly through browser geometry primitives (`getTotalLength` / `getCTM` + subpath splitting, `<use>` instance expansion, `<switch>` deduplication, and automatic vectorization of `<text>`, `<tspan>`, and HTML `<foreignObject>` labels such as draw.io / Mermaid diagrams). If a complex SVG or Auto-Draw trace exceeds War Thunder's `8,000` primitive limit or contains non-vector elements, an **Import Advisory Modal** explains what was detected and asks whether you want to **Auto-Simplify to Fit**, **Chop to 8,000 Limit**, **Continue & Import All**, or **Cancel**.
  - **Paired Tone / Shade Image *(Optional)***: Upload a separate color/shaded image alongside a clean monochrome outline image so Manga Tone hatching can use one source for shading and the other for ink outlines, with **Swap** and **Offset / Scale** fine-tuning.
- **Auto-Draw Vectorizer Box** *(displays detected `Dots / Lines / Quads` badge and live `0 / 8,000` sight budget meter)*:
  - **`Mode`**:
    - **`Color Dot Mosaic (Full-Color Image)`** *(Default)*: Converts full-color photos, emblems, and transparent PNG cutouts directly into War Thunder `drawTexts` items using calibrated `"┒"` circle glyphs with per-element `color:c=R, G, B, A;` and `highlight:b=no;`. Defaults to **`Ultra (640px)`** (`Sampling Grid`: `Draft 320px` / `Standard 480px` / `Ultra 640px`), **`8000 dots`** (`Dot Budget`: `100–8,000`), **`3.0x Contour Weight`** (`0.1x–3.0x`), **`Keep Inside Frame`**, and **`Mask Transparency`**. Automatically runs **`Build Mosaic`** / **`Rebuild Mosaic`** when an image is loaded, cropped, or settings change, lets you scrub **`Dot Budget`** downward instantaneously on cached results, and seamlessly awaits any in-progress build if you click **`Auto-Draw to Reticle`**.
    - **`Smart Line Art (Pure Centerline)`**: Topology-aware centerline vectorizer built for line art, emblems, and anime/mascot art. Uses a chroma-aware luminance blend, a Background-Only 2D Integral Image (`>= Otsu threshold`), 1px-padded Zhang-Suen thinning, junction spur pruning, **Junction Super-Node clustering**, tangent-aligned X-crossing/T-crossbar branch merging, multi-pixel chord corner detection with non-shrinking Taubin smoothing, and sub-pixel darkness-ridge centering.
    - **`Line Art + Solid Fills (Smart Hybrid)`**: Uses an exact 2D Felzenszwalb-Huttenlocher Euclidean Distance Transform (EDT) circular morphological opening to separate thick filled areas (eyes, shadows, silhouettes) from strokes/crossings, extracting hole-preserved solid polygons (`drawQuads`) merged into minimal convex quads alongside clean centerline strokes (`drawLines`).
    - **`Crisp Contours (Sub-Pixel Outlines)`**: Uses sub-pixel linear-interpolated Marching Squares with hole nesting, Taubin smoothing, and optional Solid Fill / Outline export.
    - **`Illustration / Photo Edges (Canny)`**: Applies Sobel gradient magnitude, non-maximum suppression, dual-threshold hysteresis, spur pruning, and topology graph chaining for photos or shaded illustrations.
    - **`Manga Tone & Hatching (Shading + Ink)`**: Quantizes image brightness into 3–5 tonal bands (with **`Outline Pass`**, **`Gradient Flatten`**, **`Brightness Curve`**, **`Highlight / Midtone / Dark Mid / Solid Dark Cut`**, **`Hatch Angle`**, light/mid/dense spacing sliders, **`Cross-Hatch Dense`**, **`Clip Near Outlines`**, **`Outline Gap`**, **`Solid Dark Fill`**, and **`Solid Strip Size`**) paired with optional ink outlines.
  - **`Sensitivity`** (`5%` to `99%`, default `72%`): Higher values capture lighter pencil lines, subtle shading, and colored details; lower values keep only bold high-contrast strokes.
  - **`Contrast Boost`** (`1.0x` to `4.0x`, default `1.6x`): Stretches tonal separation around the image mean before thresholding.
  - **`Detail Scale` & `Resolution`** (`Custom Slider` `256px–2560px` default `960px`, `Native Image (1×)`, or `2× Supersample`): Longest-edge sampling grid resolution for monochrome vectorization modes (applied inside the cropped region when **Crop Trace Area** is active).
  - **`Smoothing`** (`0.20px` to `3.50px`, default `0.65px`): Corner-preserving piecewise Ramer-Douglas-Peucker tolerance.
  - **`De-Speckle`** (`1px` to `16px`, default `3px`): Minimum pixel chain length required before a traced path is kept.
  - **`Spur Trim`** (`0px` to `12px`, default `3px`): Prunes short whisker/twig spurs at line junctions without removing legitimate lines.
  - **`Solid Size` & `Solid Areas`** *(shown in Smart Hybrid / Crisp Contours modes)*: Adjusts the minimum half-thickness radius (`2.0px–16.0px`, default `3.5px`) used to separate thick solid fills, and switches between **`Solid Fill (Merged Quads)`** (with hole bridging) or **`Crisp Outlines Only`**.
  - **`Stroke Type`**: Exports traced paths as **`Standard Lines (drawLines)`**, **`Uniform Ribbon (drawQuads)`** (miter-joined strips with bevels on hairpin turns), or **`Variable-Width Ink (drawQuads)`** (dynamic stroke thickness sampled per vertex from exact EDT radii).
  - **`Preview`**: Switches live overlay rendering between **`Cyan Vector Overlay`**, **`High-Contrast Vectors`** (dark halo under cyan vectors), **`Ink Mask + Vectors`**, and **`In-Game Sight (True Reticle)`**.
  - **`Layer` Dropdown**: Routes traced geometry or mosaic dots to **`Drawn Layer`** or **`Base Layer`**.
  - **`Crop Trace Area` & `Reset Crop`**: Toggles an interactive amber ROI box on canvas so Auto-Draw isolates and upscales a specific region of the reference image.
  - **`Live Preview`**, **`Replace Last`**, **`Invert B/W`**, **`Bridge Gaps`**, and **`True Line Width`**.
  - **`Auto-Draw to Reticle`** & **`Undo`**: Commits the built mosaic dots or vectorized lines/quads into your sight with one-click Undo.

---

### Panel 5: Reticle Layers & Static Base
The editor manages two layers so you can modify or draw over existing sights safely:

- **Base / Uploaded `.blk` Card** *(Blue dot, displays shape count)*:
  - **Visibility** & **Lock** toggles: Hide/show or lock the Base Layer so selection, dragging, and erasing never touch the underlying crosshair while you draw on top.
  - **`Include Base in Export`**: Checked by default. Uncheck if you used another sight only as a tracing guide and want to export *only* your Drawn Art Overlay.
  - **`Overlay: Append` / `Overlay: Replace`**: Controls whether clicking `Overlay .blk` adds to the existing Base Layer or replaces only the Base Layer.
  - **`Static Template Selector` + `+ Static Sight`**: Synthesizes **`Static: Auto From File`**, **`Static: Standard Crosshair`**, or **`Static: Ariete + HUD`** vector elements directly into the Base Layer at any time.
  - **Quick Transform (`dX`, `dY`, `Scale` + `Apply`)**: Shifts and scales the entire Base Layer around its center in one click.
  - **`Flip H` / `Flip V` / `Center` / `Clear`**: Flips the Base Layer, centers its bounding box at `(0, 0)`, or clears all Base Layer shapes.
  - **`Split H-Axis` / `Split V-Axis`**: Generates clean full-viewport split crosshair centerlines leaving an open aiming gap around `(0, 0)`.
- **Drawn Art Overlay Card** *(Green dot, displays shape count)*:
  - **Visibility** & **Lock** toggles: Toggle visibility or lock state for your custom Drawn Art layer.
  - **`Merge to Base`**: Moves all Drawn shapes into the Base Layer.
  - **`Center`**: Centers the Drawn Layer's bounding box at `(0, 0)`.
  - **`Clear Drawn`**: Deletes all shapes on the Drawn Layer.
- **Sight Optimizer & Complexity Box**:
  - **Complexity Meter (`0 / 8000`)**: Displays total primitives (`Lines + Quads + Circles + Texts`) relative to the `8,000` recommended ceiling (turns red if exceeded).
  - **`Detail Kept` Slider (`5%` to `99%`, default `75%`)**: Higher values preserve fine curves (`99%` merges nearly collinear segments cleanly); lower values weld larger gaps, merge short segments, and decimate vertices aggressively. Dragging the slider after clicking **Optimize Sight** scrubs detail live against your stored pre-optimization baseline.
  - **`Weld Gaps`**: Snaps and merges nearby line endpoints across small sub-pixel gaps before simplifying chains.
  - **`Optimize Quads`**: Also prunes micro-quads and merges aligned quad strips.
  - **`Optimize Sight`**: Runs bidirectional spatial-grid polyline chaining + Ramer-Douglas-Peucker simplification across lines (and quad optimization if enabled).
  - **`Undo Optimize`**: Dedicated one-click restore button that brings back 100% of your original un-optimized baseline geometry.

---

### Panel 6: Selection & CAD
*(Active whenever 1 or more shapes are selected)*

- **Header Badge**: Displays count of selected primitives.
- **Layer & Origin**:
  - **`To Drawn` / `To Base`**: Moves selected shapes to the Drawn or Base layer.
  - **`Center (0,0)`**: Centers the selection's bounding box at the sight origin `(0, 0)`.
- **Symmetry**:
  - **`Mirror Copy X` / `Mirror Copy Y`**: Duplicates the selection mirrored across `X = 0` or `Y = 0`.
  - **`Transfer X` / `Transfer Y`**: Shifts (reflects without duplicating) selected shapes across `X = 0` or `Y = 0`.
- **Text RGBA & Draw Order** *(shown when at least one `drawTexts` element is selected)*:
  - Batch-apply (**`Set RGBA`**) or **`Reset`** per-element RGBA `color:c` across selected texts/dots, and adjust draw order with **`Top` / `Raise` / `Lower` / `Base`** (controls layering of overlapping `"┒"` dots in-game).
- **CDK Per-Element Flags** *(applies to all selected elements)*:
  - **`move:b`**: Toggles `move:b=true` (moves vertically with range correction; mutually exclusive with `moveRadial:b`).
  - **`thousandth:b`**: Toggles `thousandth:b=true` (uses mils/thousandth coordinate scaling).
  - **`highlight:b`**: Toggles `highlight:b=yes` (boosts illumination glow in-game).
- **Circular Motion (`moveRadial`)**:
  - Toggle **`moveRadial:b`** *(mutually exclusive with `move:b`)*, edit **`Pivot X / Y` (`radialCenter`)**, **`Angle / Speed`** (`radialAngle` / `radialMoveSpeed`), or click **`Sync Radius`** (`Rigid Mult × radius`) so multi-radius vector digits rotate rigidly as a single dial.
  - Multi-selection automatically preserves differing `radialAngle` / `radialMoveSpeed` values unless explicitly overwritten.
- **Exact Numeric Transforms**:
  - **`Shift dX/dY` + `Go`**: Translates selection by exact coordinates.
  - **`Scale / Rot` + `Go`**: Scales and rotates selection around its bounding-box center by exact values.
- **Radial / Circular Array**:
  - **`Copies`** (`2` to `60`, default `6`) + **Pivot** (`Around (0,0)` or `Selection Center`) + **`Create Radial Array`**: Creates evenly spaced circular copies around the chosen pivot (`360° / Copies`).
- **Convert & Simplify Selection**:
  - **`Detail Kept` Slider (`5%–99%`) + `Simplify Selected` + `Undo`**: Runs the polyline chainer and RDP simplifier exclusively on the currently selected unlocked lines, with live scrubbing and dedicated one-click Undo.
  - **`Select Chain`**: Expands a selected line to all connected line segments forming the same stroke or loop (same as double-clicking a line).
  - **`Smooth Curves`**: Applies corner-preserving Taubin curve smoothing to selected connected line chains (removes angular zig-zags while keeping sharp vertices crisp).
  - **`Weld Gaps`**: Snaps nearby loose open endpoints on selected lines cleanly together.
  - **`Lines to Quads`**: Converts selected connected `drawLines` chains into continuous miter-joined filled `drawQuads` strips (with automatic beveling at sharp corners) using the active brush thickness.
  - **`Quads to Lines`**: Extracts the 4 outer edges of selected `drawQuads` into wireframe `drawLines`.
- **Single-Element Numeric Inspector** *(shown when exactly 1 shape is selected)*:
  - Direct numeric editing of **`Line`** (`X1, Y1, X2, Y2`), **`Quad`** (`TL/TR/BR/BL X & Y`), **`Circle`** (`Center X/Y, Diameter, Thickness, Start Deg, End Deg`), or **`Text`** (`Text string, Align, X, Y, Size` down to `0.01`).

---

### Panel 7: Sight Global Settings (CDK)
Maps directly to War Thunder's top-level `.blk` header properties and blocks:
- **`Central Vert` (`drawCentralLineVert:b`)**: Draws War Thunder's built-in full-height vertical central crosshair line.
- **`Central Horz` (`drawCentralLineHorz:b`)**: Draws War Thunder's built-in full-width horizontal central crosshair line.
- **`Sight Mask` (`drawSightMask:b`)**: Enables the optic mask (and switches the canvas backdrop between framed optic mask and full-screen view).
- **`Smooth Edge` (`useSmoothEdge:b`)**: Enables smooth anti-aliased sight mask edges in-game.
- **`Range Readout` (`drawDistanceCorrection:b`)**: Enables/disables the in-game range correction text readout.
- **`Gun Correction` (`applyCorrectionToGun:b`)**: Controls whether zeroing elevates the gun (`yes`) or shifts aiming chevrons/ladders downward (`no`, used by TZF-style sights).
- **`Mil Standard` (`thousandth:t`)**: Selects angular mil formula **`USSR (1/6000)`**, **`NATO (1/6400)`**, or **`Real (1/6283)`** (live canvas preview adjusts `thousandth:b=true` coordinates accordingly).
- **`lineSizeMult`** & **`fontSizeMult`**: Global line thickness and text size multipliers used by War Thunder.
- **`Day Color` (`crosshairColor:c`)** + Alpha (`0–255`): Base reticle color and opacity in `Day` mode.
- **`Illum Color` (`crosshairLightColor:c`)** + Alpha (`0–255`): Illuminated reticle color and opacity in `Illum` mode.
- **`NVG Color` (`crosshairNvColor:c`)** + Alpha (`0–255`): Night-vision optic reticle color and opacity in `NVG` mode.
- **`Thermal Color` (`crosshairThermalColor:c`)** + Alpha (`0–255`): Thermal sight reticle color and opacity in `Thermal` mode.
- **`Dist Offset` (`shotDistScaleOffset:i`)**: Horizontal pixel/scale offset for the ballistic distance scale (synced with Panel 3).
- **`Classic Rangefinder & Ally Readout (CDK)`**: Direct controls for **`RF in mils` (`rangefinderUseThousandth:b`)**, **`Additional Ticks` (`drawAdditionalLines:b`)**, **`RF Offset X / Y` (`rangefinderHorizontalOffset:r` / `rangefinderVerticalOffset:r`)**, **`RF Text Scale` (`rangefinderTextScale:r`)**, **`RF Bar Fill` / `RF Bar Bg` (`rangefinderProgressBarColor1:c` / `rangefinderProgressBarColor2:c`)** with alpha sliders, **`Ally Offset X / Y` (`detectAllyOffset:p2`)**, **`Ally Text Scale` (`detectAllyTextScale:r`)**, and **`Range Readout X / Y` (`distanceCorrectionPos:p2`)**. Live preview renders in **Range Preview** when no modern HUD preset `rangefinder` widget is shown.
- **`Classic Scale Notch Sizes (CDK)`**: Collapsible disclosure exposing **`crosshairHorVertSize:p2`**, **`crosshairDistHorSizeMain:p2`**, and **`crosshairDistHorSizeAdditional:p2`**.
- **`matchExpClass (all_tanks)`**: Checkboxes for **`Tanks / MBT` (`exp_tank`)**, **`Heavy Tanks` (`exp_heavy_tank`)**, **`Tank Destroyers` (`exp_tank_destroyer`)**, and **`SPAA` (`exp_SPAA`)**. Included by default on blank and exported classic `.blk` files so sights work in `UserSights/all_tanks/` as well as vehicle-specific folders.
- **Preserved Advanced Properties**: Top-level blocks (`crosshair_distances`, `crosshair_hor_ranges`, `reticle`, HUD blocks) and CDK per-element radial properties (`moveRadial:b`, `radialCenter:p2`, `radialAngle:r`, `radialMoveSpeed:r`, `center:b`) found in existing `.blk` files are parsed and preserved cleanly on export.

---

## 6. Complete Keyboard & Mouse Shortcuts

| Input | Action |
| :--- | :--- |
| **`V`** | Select / CAD Edit tool |
| **`L`** | Line Segment tool |
| **`P`** | Polyline Chain tool |
| **`S`** | Smooth Curve / Spline tool |
| **`B`** | Freehand Brush / Pen tool |
| **`Q`** | Filled Quad / Polygon tool |
| **`F`** | Region Shade & Fill tool (Auto-Flood Region / Custom Polygon) |
| **`R`** | Rectangle / Square tool |
| **`C`** | Circle / Arc tool |
| **`G`** | Tactical Shape Stamp tool |
| **`T`** | Text / Sight Glyph / Font Vector tool |
| **`E`** | Eraser tool |
| **`H`** | Pan tool |
| **`[` / `]` / `Alt + 0`** | Tilt viewport visually `-15°` / `+15°` / reset to `0°` *(does not modify `.blk` coordinates)* |
| **`Spacebar + Drag`** or **`Middle-Click + Drag`** | Pan viewport temporarily from any tool |
| **`Mouse Wheel`** | Zoom in/out toward the cursor |
| **`Shift + Click / Drag`** | Multi-select (`V`), keep aspect ratio on Scale handles (`V`), axis-lock dragged HUD widgets (`V`), 15-degree snap on Rotate handles / Ref Image rotation / `L` / `P` / `S`, force Square (`R`), or interactive Stamp rotation (`G`) |
| **`Alt + Drag`** | Temporarily bypass snap alignment guides while dragging a HUD widget |
| **`Double-Click`** | Finish `Polyline` / `Spline` / `Polygon`; with `Select (V)`, double-click a **line** to select its connected chain or double-click **text** to edit |
| **`Enter`** | Finish active `Polyline` / `Spline` / `Polygon`, or confirm Text input |
| **`Escape`** | Close Raw `.blk` modal, Quick Guide modal, or Text popover, cancel active polyline/pending line start, or clear selection |
| **`Arrow Keys`** | Nudge selected shapes by `0.0025` units (or selected HUD widget by `1px` when `Drag HUD` is active) |
| **`Shift + Arrow Keys`** | Nudge selected shapes by `0.02` units (or selected HUD widget by `10px`) |
| **`Ctrl + Z`** | Undo |
| **`Ctrl + Y`** or **`Ctrl + Shift + Z`** | Redo |
| **`Ctrl + C` / `Ctrl + V`** | Copy / Paste selected shapes (pastes onto Drawn layer) |
| **`Ctrl + D`** | Duplicate selected shapes (onto Drawn layer) |
| **`Ctrl + A`** | Select all visible, unlocked shapes |
| **`Ctrl + S`** | Save / Download `.blk` file |
| **`Backspace` / `Right-Click`** *(while drawing `P`/`S`/`Q`)* | Remove the last placed vertex without canceling the entire stroke |
| **`Delete` / `Backspace`** *(idle)* | Delete selected unlocked shapes |

---

## 7. Step-by-Step Workflows

### Workflow 1: Drawing Custom Art Over an Existing Sight
1. Pick any sight from the **`sights/`** dropdown (or click **`Overlay .blk`** / **`Open .blk`**).
   - Classic presets synthesize static crosshair and range scale guides onto the **Base Layer** (and using **Overlay .blk** on a HUD preset similarly generates wireframe guides in Base).
2. In **Panel 5 (Reticle Layers & Static Base)**, enable **Lock** on the **Base Layer** so you cannot accidentally move or erase it. *(Optional: toggle **`Color Layers`** in Panel 1 to see Base in Cyan and Drawn Art in Emerald).*
3. Draw using the left toolbar (`L`, `S`, `B`, `Q`, `G`, `T`) or use **Auto-Draw** in Panel 4 to trace a reference image onto the **Drawn Layer**.
4. Keep **`Include Base in Export`** checked if you want both combined, or uncheck it to export *only* your custom Drawn overlay, then click **`Save .blk`**.

### Workflow 2: Converting an Image or SVG Automatically with Auto-Draw
1. Click **`Ref Image`** in the top bar (or drag-and-drop a `PNG`/`JPG`/`WebP`/`SVG` onto the canvas), or click **`Import .svg`** inside Panel 4 to import raw SVG vector paths directly without rasterization.
2. In **Panel 4 (Ref Image & Auto-Draw)**, check **`Move / Resize Image on Canvas`** and position the image inside the **16:9 viewport** (optionally enable **`Crop Trace Area`** to isolate one part of the image).
3. With **`Color Dot Mosaic (Full-Color Image)`** selected (default at **`Ultra (640px)`**, **`8000 dots`**, **`3.0x Contour Weight`**), the mosaic builds automatically for your image. Scrub **`Dot Budget`** to preview different budgets cleanly and adjust draw order anytime in **Panel 6** (`Top / Raise / Lower / Base`).
4. For monochrome linework or shading instead of full-color dots, switch **Mode** to **`Smart Line Art (Pure Centerline)`**, **`Line Art + Solid Fills (Smart Hybrid)`**, **`Crisp Contours`**, or **`Manga Tone & Hatching`** and fine-tune **`Sensitivity`**, **`Spur Trim`**, and **`Smoothing`** (try **`Ink Mask + Vectors`** to inspect exact pixel detection).
5. Click **`Auto-Draw to Reticle`**, then refine individual chains with **Smooth Curves**, **Weld Gaps**, **Region Shade & Fill (`F`)**, or **Optimize Sight**.

### Workflow 3: Building a Complete Sight + HUD Preset (`_reticle.blk` + `_preset.blk`)
1. Design or trace your custom reticle on the canvas, and open **Panel 3: Tank Sight Preset (HUD)** to customize the 1920x1080 HUD widgets (or apply a quick template such as **`Pro Competitive HUD (All 5 Widgets)`** or **`Minimal Custom HUD (Default)`**).
2. Toggle **`Drag HUD`** to drag **`RF`**, **`Turret`**, **`FOV`**, **`Ready`**, and **`Ammo`** into exact 1920x1080 positions with live snap guides, and configure **`reticle {}`** thickness/font overrides and 4-mode optic colors (**Day** / **Illum** / **NVG** / **Thermal**).
3. Set **Export Mode** to **`Both Files (<name>_reticle.blk + <name>_preset.blk)`** (or click **`Save Both`**).
4. **WT Reticle Studio** automatically exports two clean, separated files:
   - **`<filename>_reticle.blk`** (pure reticle geometry, `matchExpClass`, and distance scales, with zero HUD preset pollution)
   - **`<filename>_preset.blk`** (pure 1920x1080 HUD layout + 4-mode colors, with `crosshair:t="<filename>_reticle"` automatically linking to your companion reticle file).

---

## 8. How to Install Your `.blk` Sight & HUD Preset in War Thunder

War Thunder separates **Reticles** (the drawn vector lines, circles, quads, and range scales) and **HUD Presets** (the 1920x1080 Rangefinder, Turret, FOV, Gun Ready, Bullet Type widgets, and 4-mode optic colors) into **two separate `.blk` files in two different folders**:

1. Click **`Save .blk`** in the top-right corner of **WT Reticle Studio** (or press **`Ctrl + S`** / click **`Save Both`** in Panel 3). Make sure your base filename **does not contain spaces** (for example, `mandala`).
2. Place the two exported files into their corresponding War Thunder **`UserSights`** folders:
   - **File 1: Reticle (`<filename>_reticle.blk`)**:
     - **For ALL ground vehicles at once**:
       `C:\Users\<username>\Documents\My Games\WarThunder\Saves\<player-ID>\production\UserSights\all_tanks\<filename>_reticle.blk`
       *(Make sure the vehicle classes you want are checked under **`matchExpClass (all_tanks)`** in **Sight Global Settings (CDK)**; all four are enabled by default).*
     - **Or for a specific tank only**:
       `C:\Users\<username>\Documents\My Games\WarThunder\Saves\<player-ID>\production\UserSights\<tank-ID>\<filename>_reticle.blk`
   - **File 2: HUD Preset (`<filename>_preset.blk`)**:
     - Place in your **`tank_sight_presets`** folder:
       `C:\Users\<username>\Documents\My Games\WarThunder\Saves\<player-ID>\production\UserSights\tank_sight_presets\<filename>_preset.blk`
     - *(Note: HUD widget blocks placed inside `all_tanks` or `<tank-ID>` are ignored by War Thunder, and `drawLines` placed inside `tank_sight_presets` are ignored. Exporting `<filename>_preset.blk` automatically sets `crosshair:t="<filename>_reticle"` so selecting the preset loads your reticle too.)*
3. Launch War Thunder, go to **Options → Main Parameters → Ground Vehicle Battle Settings → Sight settings**:
   - Under **Choose preset**, select **`<filename>_preset`** (this loads your HUD layout, colors, and automatically selects `<filename>_reticle` under **Reticle**), or select **`<filename>_reticle`** directly under **Reticle**.

---

## 9. Troubleshooting

- **My image quality looks fine in the editor, but much worse in War Thunder (blurry, gaps, or distorted)**:
  - **Set War Thunder's Reticle Font Size to `Small text` (or turn Reticle Parameters `Off`)**:
    1. In War Thunder, open **Options → Main Parameters → Ground Vehicle Battle Settings → Sight Settings**.
    2. Select your sight under **Reticle**.
    3. Expand **Reticle Parameters** on the left panel.
    4. Set the first dropdown to **On**, keep line thickness on **default**, and set the text size dropdown to **Small text** instead of Medium or Large *(or set **Reticle Parameters** to **Off** so War Thunder uses the `.blk` file's built-in `fontSizeMult`)*.
    5. Save your preset and test in Test Drive.
    - *Why:* **Color Dot Mosaic** uses calibrated `drawTexts` (`┒`) glyphs, so Medium/Large font size overrides inflate dots into blurry overlapping blobs (while wrong scaling shrinks them into gaps).
  - **Check Upscaling & Anti-Aliasing (TAA / DLSS / FSR / XeSS)**:
    - Under **Options → Graphics**, temporal anti-aliasing and upscalers can blur or smear thin custom sight lines and tiny mosaic glyphs. Test at native resolution with upscaling off (or TAA off / FXAA) to check if post-processing is causing the blur.
  - **Make sure `mils` (`thousandth`) is OFF before Auto-Draw**:
    - In **Drawing & Grid Options**, verify **`mils`** is unchecked before clicking **Auto-Draw to Reticle**.
    - *Why:* When `mils` (`thousandth:b=true`) is enabled, element coordinates scale dynamically with each tank's optic magnification (zoom FOV) instead of staying fixed to screen coordinates. For **Color Dot Mosaic**, dot *positions* stretch apart or bunch together with zoom while dot *sizes* remain fixed in font units, turning the image into scattered gaps or overlapping blobs.
  - **Verify true geometry & primitive limits**:
    - Uncheck **`Show`** under **Ref Image & Auto-Draw** in the editor to ensure the crisp reference PNG/JPG isn't bleeding through underneath and hiding gaps.
    - If combining a base crosshair with `8,000` dots, lower **Dot Budget** (e.g., `3,000–5,000`) so War Thunder doesn't truncate the fine-detail refinement dots at the end of `drawTexts`, and remember to **restart War Thunder** instead of relying on `Alt + F9`.
- **`Alt + F9` to reload sights in-game does not work**:
  - Pressing **`Alt + F9`** to reload custom sights without closing War Thunder will likely **not** work, as hot-reloading has been unreliable in War Thunder for years. **The reliable solution after adding or editing a `.blk` sight is to restart the game.**
- **Sight does not show up or fails to load in War Thunder**:
  - **The sight name must not have spaces in it.** Make sure your `.blk` filename uses underscores instead of spaces (for example, use `my_sight.blk` instead of `my sight.blk`).
  - If placing the sight inside `UserSights\all_tanks\`, verify that the **`matchExpClass (all_tanks)`** vehicle classes are checked in **Sight Global Settings (CDK)** before saving.
- **Auto-Draw detects too little or nothing from my reference image**:
  - Increase **`Sensitivity`** (`80%–95%`) and **`Contrast Boost`** (`2.0x–3.0x`), or enable **`Invert B/W`** if the image has light lines on a dark background.
  - Try switching between **`Smart Line Art`** (best for sketches/lineart) and **`Illustration / Photo Edges (Canny)`** (best for full-color photos/artwork).
- **Reticle has too many segments / in-game FPS drops or War Thunder hits primitive limits**:
  - Open **Reticle Layers & Static Base → Sight Optimizer & Complexity**, adjust **`Detail Kept`** downward (`50%–75%`), and click **`Optimize Sight`** (or click **`Undo Optimize`** if you want to restore full detail and pick a higher percentage).
- **Custom sight doesn't match the proportions I saw in the editor**:
  - Remember the outer viewport rectangle in the editor represents the exact **16:9** in-game screen (`Y: -0.5 to +0.5`, `X: -0.8889 to +0.8889`). Elements with `thousandth:b=true` scale with gunner optic magnification (zoom FOV), while elements with `thousandth:b=false` remain fixed in screen coordinates.

---

## Credits

Created by **[joshua-cislini](https://github.com/joshua-cislini)**.

Showcase image original artist: **@kiyasha81**

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

---

> [!NOTE]
> **Disclaimer:**\
> I am by no means a web developer. My background is primarily in C, embedded C, C++, and C#. \
> Any web projects here are built purely for recreational purposes with the assistance of AI coding agents.
