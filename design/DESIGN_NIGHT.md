# Kalima design night: what to build

This folder is the design reference for the night session. It replaces the visual part of
KALIMA_SPEC.md section 9 (the old ember / sage palette, Instrument Sans and Fraunces are retired).
Product behaviour, AI pipeline, privacy and Firebase rules in KALIMA_SPEC.md do not change.

## 0. What is in this folder

- `screens/*.png`: the target look. Open them before you start and compare your result to them at 1440x900.
  The paper swatches in the board toolbar appear empty in these PNGs: that is a rendering limit,
  the real swatches show a tiny lined / grid / plain sample.
- `mockups/*.dc.html`: the source of each mockup (HTML with inline styles, plus a small logic class at the
  bottom). They are a reference for exact sizes, colors, copy and behaviour. Do not copy the file
  format into the app: rebuild in our React + TypeScript + CSS-variable codebase.
  - `Main.dc.html`: the student workspace (3 panels).
  - `Course.dc.html`: a course page.
  - `Landing.dc.html`: the landing page.
  - `Logo.dc.html`: the logo study (B3 is chosen).
- `brand/kalima-mark.svg` (on light backgrounds) and `brand/kalima-mark-on-night.svg` (on #0A1628).

## 1. Design principles

- Sober, light, precise. Inspired by Claude and ChatGPT layouts, with X-like typography. No gradients
  on buttons, no glassmorphism, no emoji, no decorative AI sparkles, no "AI-powered" wording.
- The board is the hero. Everything else stays quiet so the handwriting stands out.
- Light theme only. No dark theme tonight.
- UI copy in English, short, no em dashes (use commas, colons or full stops). Never mention
  "Gemini Nano", "0 bytes" or model names in the student UI. The privacy chip says "On device" or "Cloud".

## 2. Tokens (replace the content of `src/ui/tokens.css`)

Colors
- `--night: #0A1628` primary dark (logo, dark buttons, banners, footer areas)
- `--blue: #1877F2` accent; `--blue-hover: #0E5FCC`; `--blue-tint: #EAF2FE`; `--blue-soft-border: #CFE0FB`
- `--ink: #0F1419` main text; `--ink-2: #536471` secondary text; `--ink-3: #6B7785` meta, labels
- `--line: #E6EAF0` borders; `--line-soft: #EFF2F5` dividers
- `--surface: #FFFFFF`; `--surface-2: #F7F8FA` sidebar and board panel; `--surface-3: #F2F4F7` chips, user bubble, segmented control
- `--selected: #EAF0F7` selected row in sidebar
- Paper: `--paper-rule: #DFE7F1` (lined, 38 px step), `--paper-grid: #E6ECF3` (19 px grid)
- Student ink `#0F1419`, tutor ink `--blue`
- Course tiles: blue `#1877F2`, night `#0A1628`, sky `#0EA5E9`, amber `#F59E0B`, green `#16A34A`
- Status: success `#16A34A`, warning `#B45309`, danger `#C02626` (use only for states)

Type
- UI: Inter (400, 500, 600, 700, 800). Self-host it in `public/fonts/` with its OFL licence (the app must
  work offline). Get the woff2 from the `@fontsource-variable/inter` npm package or the official Inter release.
  `-webkit-font-smoothing: antialiased`.
- Handwriting on the board: Kalam (already self-hosted, keep `Kalam-full.ttf` for √ and →).
- Sizes: body 15 px / 1.6; small 13 px; meta 12 px; page title 16 px 700; landing h1 66 px 700
  letter-spacing -2.6 px; h2 44-46 px letter-spacing -1.4 px. Headings in `--night`.

Shape
- Radii: pill buttons 999 px; inputs 12 px; cards 16-24 px; small buttons 8-10 px.
- Shadow: composer `0 4px 18px rgba(15,20,25,.06)`; sheet `0 1px 3px rgba(15,20,25,.05)`.
- Focus ring: `0 0 0 2px var(--blue)` everywhere, visible on keyboard focus.

Remove Instrument Sans, Fraunces, Caveat and Patrick Hand from the app (keep the files only if a dev page needs them; otherwise delete them and their licences).

## 3. Logo

Mark B3 "Notebook board": a night board with three notebook rings on top, a handwritten white k, and a
short blue line (the tutor's next line). Files in `brand/`.
- Replace `src/ui/Logo.tsx` with this mark (inline SVG, 32x32 viewBox). Wordmark "Kalima", Inter 700, 18 px, letter-spacing -0.3 px.
- `public/favicon.svg` = the mark. Regenerate `public/brand/` PNG icons (32, 192, 512, maskable 512 with
  the mark centred on `#EAF2FE` with safe padding) and update the PWA manifest colors
  (`theme_color #0A1628`, `background_color #FFFFFF`).
- On night backgrounds use the `on-night` variant.

## 4. Student workspace (`screens/workspace-*.png`, `mockups/Main.dc.html`)

Full-height, three panels, no page scroll (each panel scrolls on its own).

Left sidebar, 268 px, `--surface-2`, right border, collapsible (button in its header; when closed, an
"open sidebar" button appears at the left of the main header).
- Logo + wordmark, collapse button.
- "New chat": blue pill, full width. Opens a revision chat in the current course.
- "Search chats": quiet outlined button (filters recents; a simple text filter is enough).
- Courses: the classes the student joined. Each row: 30 px rounded tile with a short glyph (x², △, { }, F, %)
  in the course color, course name 13.5 px 600, teacher 12 px. Selected row `--selected`. "+" joins a class (goes to /join).
- Recents: the student's sessions (Dexie), newest first, dot in the course color, title ellipsis. Click opens it.
- Bottom: avatar initials on night circle, name, "Student".

Main column.
- Header: breadcrumb "Course › Teacher" (13 px `--ink-3`), title 16 px 700; segmented control
  Assignment | Revision (pill, white thumb); "Board" toggle button (blue tint when the board is open).
- Mode line chip centred at the top of the thread: "Assignment · hints only" or "Revision · full explanations".
- Messages: student = right-aligned grey bubble (`--surface-3`, radius 20). Tutor = no bubble, small logo
  avatar at left, text 15 px / 1.6, then chips: "Hint n of m" (blue tint) or "Step n of m" in revision,
  the concept chip, the privacy chip ("On device" / "Cloud", existing PrivacyChip restyled).
- Thread max width 720 px, centred.
- Composer: card radius 24, shadow, textarea, bottom row: "+" (attach / photo of work), "Check my work",
  "Hint", spacer, mic, round night send button. Under it a one-line note.
  - Mic: in Assignment it is disabled with a slash icon, tooltip and note "Voice is off during assignments.
    Kalima gives hints, never the final answer." In Revision it is enabled (blue tint) and uses the Web
    Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) to fill the textarea; hide it if the API is missing.

Board panel, 460 px, `--surface-2`, left border, closable, opened automatically when the tutor writes.
- Toolbar: "Board" label; tool segmented control Type | Pen | Eraser (selected = night background, white text);
  "Pen" toggle (shows or hides the moving pen icon while the tutor writes); three paper swatches
  (lined, grid, plain) with the selected one outlined blue; close button. Paper choice is remembered (existing sheetPrefs).
- Sheet: white card radius 14, ruled background aligned to 38 px rows:
  `repeating-linear-gradient(#fff 0 37px, var(--paper-rule) 37px 38px)`; grid = 19 px; plain = white.
  Every written line sits ON a rule: row height 38 px, `align-items: flex-end`, 3 px bottom padding.
  First row = header: exercise title left, "Kalima · step n of m" right, 12 px.
  Line numbers 11 px `#9AA5B1` for the student's lines. Student lines in Kalam 23 px ink, tutor lines in
  Kalam 23 px blue. A tutor mark (circle with "sign?") can sit at the end of a student line.
- Writing animation: keep the existing teacher pace (about 9 characters per second, ±20 % per character,
  pauses after "=" and between lines, Calm / Normal / Quick, click to finish). The text is revealed left to
  right (clip-path), and when Pen is on, a small night pen icon rides the writing edge. Respect
  `prefers-reduced-motion` (no animation, everything shown).
- Line by line: the tutor never shows a whole solution at once. Its sheet lines are revealed one at a time:
  the first line appears, then the student presses "Next line" for the next one. "Show all" writes the rest
  (Revision only; in Assignment, hide "Show all" and the sheet only ever holds the next small move).
  Footer row under the writing tray: "Kalima's lines" label, "Next line" (blue pill), "Show all" (outlined pill).
- Drawings: the tutor can draw simple figures before writing. Implement a small figure model and renderer
  (SVG on the sheet, blue strokes drawn with stroke-dashoffset, then labels fade in, pen icon follows the
  path with CSS `offset-path` when Pen is on). Primitives: polygon (points), segment, circle, right-angle
  mark, label (text at a point). Coordinates in a 0-200 x 0-150 box; the figure takes 4 rows (152 px).
  Add `figure` as an optional field of the sheet in the cloud schema and to the device schema only for the
  "Show me on paper" action. Enforce limits in code (max 12 shapes, short labels, no answer values in labels:
  run the existing leak rules on labels).
  The demo must not depend on the model drawing: add a **Geometry demo course** ("Geometry", Mrs. Sow,
  tile △ sky) with a Pythagoras exercise (right triangle, legs 3 and 4, find c) whose pack carries the figure.
  When the student opens that exercise's board, the tutor draws the triangle first (see
  `screens/workspace-revision-pythagoras.png`). Revision lines: a² + b² = c², 3² + 4² = c², 9 + 16 = 25 = c²,
  c = √25 = 5. Assignment: the drawing, a² + b² = c², "Your turn: put 3 and 4 in".
  Write the pack content yourself, original, in English, like the other demo packs.
- Writing tray under the sheet (`screens/workspace-handwriting-tray.png`): a white card with a grip bar at
  the top (44x4 px rounded bar, `cursor: ns-resize`, `role="separator"`, ArrowUp / ArrowDown change the height by 60 px).
  - Collapsed (74 px): the typed input "Type a step, e.g. 3x = 20 - 5" + a pen button (opens the tray) +
    "Write" (night). Typed math is prettified before it is written: `^2`→², `^3`→³, `sqrt(x)`→√x, `->`→→,
    `*`→×, ` - `→ − . The line is then written in Kalam on the sheet with the animation.
  - Drag the grip up (or pick the Pen tool, or press the pen button) to open it (default 300 px, max 460 px,
    it snaps to "open" above 150 px). Open = a ruled handwriting pad (same paper as the sheet) that takes pointer
    input (mouse, finger, stylus, `touch-action: none`, pointer capture, smoothed quadratic paths), plus
    "Clear" and "Add to board". Eraser tool: tap a stroke to remove it.
  - "Add to board" crops the strokes to their bounding box and adds them as the student's next line
    (1 to 4 rows high, keeps proportions), aligned on the rules like typed lines.
  - For "Check my work", handwritten lines are sent as an image: rasterize the strokes to PNG and reuse the
    existing photo-of-work reading path if there is one (cloud, Allow-cloud policy only). In Strict mode or
    offline, show a small inline field under that line: "Type what you wrote so Kalima can check it".
- Responsive: under 1100 px the board becomes an overlay panel from the right; under 760 px the sidebar
  becomes a drawer and the board opens full screen with a close button. The composer stays reachable.

## 5. Course page (`screens/course-page.png`, `mockups/Course.dc.html`)

Route `/learn/:classId` (today StudentHome). Same sidebar. Night banner card: course name, teacher,
period, class code, "Start revising" (white pill). Then: Assignments card (each opens the workspace in
Assignment mode), "Your chats in this course" with Assignment / Revision badges, "Course documents"
(file tiles PDF / DOC with name and size, from the pack sources), and "Ms. Diallo's rules" (the teacher's
policy in plain words: hints only in assignments, voice off, cloud allowed or not).

## 6. Landing page (`screens/landing-full.png`, `screens/landing-research-hover.png`, `mockups/Landing.dc.html`)

Rebuild `/` to match the mockup, section by section, same copy:
1. Announcement bar (night): "New" pill + "The board now writes each step at a teacher's pace." + link.
2. Hero on a faint notebook grid (`#F7F9FC`, 28 px grid lines `#E3E9F1`, radial fade to the edges, a few
   faint handwritten formulas in Kalam `#C9D5E4`). Nav: logo, pill links Product, For students, For teachers,
   For schools, Research (anchors), "Log in", night "Try the demo". Badge, h1 "Hints, not answers. Written step
   by step.", subtitle, CTAs "Try the student demo" (blue) and "I'm a teacher" (outlined).
   "Try the demo" / "Try the student demo" go straight into the demo class (today `/join?code=DEMO42`; if
   possible skip the code screen and land in the workspace of the Algebra demo). "I'm a teacher" → `/teach?demo=1`.
3. Product frame: chat on the left, board on the right that writes 4 lines one after the other with the moving pen.
4. "Built with" strip (Firebase AI Logic, Gemini, Chrome built-in AI, Firestore). Plain text logos, grey.
5. "Every subject, every level": tabs Algebra, Geometry (the triangle is drawn), Probability, Chemistry
   (H₂ + O₂ → H₂O balanced), University (induction with Σ). Each tab = a mini board that writes its lines.
6. Research section "Why a board, line by line": background `linear-gradient(180deg, #FFFFFF 0%, #F3F6FB 34%,
   #C7D4E6 62%, #2A3B57 82%, #0A1628 100%)`. Four white stat cards: **−17%**, **0.98**, **56**, **1 line**.
   Each shows the big number (72 px, 800), a one-line label, and the study text shrunk and faded
   (`transform: scale(.62); opacity: .4; blur .5px; max-height: 58px`). On hover or keyboard focus the card
   lifts and scales (translateY -10px, scale 1.06, big shadow), the number turns blue, the text grows to full
   size with its source link, and the other cards fade to .6. On touch devices, tap toggles the same state, and
   when a card reaches the middle of the viewport it opens by itself (IntersectionObserver). Copy and
   links: exactly as in the mockup (Bastani et al. PNAS 2025, Mayer segmenting, Rey et al. 2019,
   Fiorella & Mayer, Sweller). The dark end holds "That is why Kalima has a Next line button, not a Solve
   button." with a blue "Next line" pill and a struck-through "Show full solution" pill.
7. How it works (3 cards with mini visuals), 8. Today vs With Kalima (grey panel vs night panel),
9. For teachers (with "Test my tutor · Held 10 of 10"), 10. For schools, 11. FAQ (accordion),
12. Final CTA on the grid, 13. Footer, 4 columns, with the line about the name
("Kalima means "word" in Arabic and echoes xalima, "pen" in Wolof.").
All animations respect `prefers-reduced-motion`.

## 7. Teacher pages

No new mockups. Apply the same system: the light sidebar shell (the teacher's classes as courses), Inter,
tokens, pill buttons, cards radius 16-20, tables with `--line` borders, charts in blue / night / grey.
The Test my tutor score uses blue for "held". Keep every feature and flow as it is.

## 8. Quality bar

- Visual check: run the dev server and compare each screen at 1440x900 with `screens/` (Playwright screenshots
  into `docs/screenshots/`). Then check 1024 px and 390 px widths.
- `npm run contrast` passes with the new tokens (update the pairs in scripts/contrast.mjs).
- Keyboard: every control reachable, visible focus, grip and pad usable, Escape closes overlays.
- tsc, eslint, unit tests and the e2e specs pass (update selectors and snapshots that change because of the redesign, never delete a test to make it pass).
- Pedagogical comments in English on every new component and on non-obvious code.
