# Google Flow Prompt Sheet — Silent Newsreels (`fiat-trap-4y`)

Production prompt sheet and compression workflow for all **11** silent **Newsreel** clips in *The Aurelia Standard*.

Each Newsreel plays edge-to-edge (`object-fit: cover`, muted, `playsinline`) via [`playNewsreel`](../src/newsreelPlayer.ts) when triggered by [`selectNewsreelForTransition`](../src/newsreel.ts). Any clip file absent from `public/newsreels/` is silently bypassed at runtime.

---

## 1. Production Specifications & Locked Visual Style Bible

Apply these constraints across every Google Flow generation so all 11 clips feel like reels from the same 1930s state archive:

- **Setting**: 1930s interwar *Republic of Aurelia* — continental European neoclassical ministries, marble banking halls, timber-and-brass cabinet rooms, cobblestone civic squares, steam-era workshops and harbors.
- **Locked Aesthetic**: Authentic 1930s 35mm silent archival newsreel footage — high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural 35mm film grain, slight mechanical projector gate flicker, soft optical lens vignette, period hand-cranked/tripod newsreel camera movement.
- **Aspect Ratio & Framing Contract**:
  - Generate at **16:9** and **8–10 seconds** duration (use Google Flow's 8s default; the compression pipeline caps output at `10s` to match `DEFAULT_MAX_DURATION_MS = 10000`).
  - Because `.newsreel-video` renders full-screen with `object-fit: cover` on both widescreen desktop and portrait mobile viewports, **keep the primary subject and dramatic action strictly centered inside the central 1:1 / 4:5 safe zone**.
  - **Keep the top-right corner uncluttered** (dark/soft sky or background) so the corner `Skip` button remains legible on all viewports.
- **Hard Negative Constraints**:
  - **Zero overlaid text**, zero title cards or intertitles, zero captions or subtitles, zero watermarks.
  - Avoid readable modern logos, modern clothing, or close-up legible newspaper headlines.
  - **Silent visual storytelling only** — do not rely on dialogue or sound; the compression script strips all audio tracks (`-an -map 0:v:0`).

---

## 2. Quick Reference Table (All 11 Canonical Clips)

| # | `NewsreelId` | Trigger Condition | Raw Input Filename | Final Static Path (`public/`) | Runtime URL (`NEWSREEL_CATALOG`) |
| --- | --- | --- | --- | --- | --- |
| 1 | `inauguration` | Run start (`fiat-trap-4y`) | `inauguration.<ext>` | `public/newsreels/inauguration.mp4` | `/newsreels/inauguration.mp4` |
| 2 | `gold_suspended` | Gold Standard suspended | `gold_suspended.<ext>` | `public/newsreels/gold_suspended.mp4` | `/newsreels/gold_suspended.mp4` |
| 3 | `regime_fiat_boom` | Entering `fiat_boom` Regime | `regime_fiat_boom.<ext>` | `public/newsreels/regime_fiat_boom.mp4` | `/newsreels/regime_fiat_boom.mp4` |
| 4 | `regime_rising_inflation` | Entering `rising_inflation` Regime | `regime_rising_inflation.<ext>` | `public/newsreels/regime_rising_inflation.mp4` | `/newsreels/regime_rising_inflation.mp4` |
| 5 | `regime_price_controls` | Entering `price_controls` Regime | `regime_price_controls.<ext>` | `public/newsreels/regime_price_controls.mp4` | `/newsreels/regime_price_controls.mp4` |
| 6 | `crisis_gold_run` | `GOLD_RUN` Crisis | `crisis_gold_run.<ext>` | `public/newsreels/crisis_gold_run.mp4` | `/newsreels/crisis_gold_run.mp4` |
| 7 | `crisis_empty_shelves` | `EMPTY_SHELVES` Crisis | `crisis_empty_shelves.<ext>` | `public/newsreels/crisis_empty_shelves.mp4` | `/newsreels/crisis_empty_shelves.mp4` |
| 8 | `crisis_debt_squeeze` | `DEBT_SQUEEZE` Crisis | `crisis_debt_squeeze.<ext>` | `public/newsreels/crisis_debt_squeeze.mp4` | `/newsreels/crisis_debt_squeeze.mp4` |
| 9 | `authoritarian_overtime` | Entering `AUTHORITARIAN_OVERTIME` | `authoritarian_overtime.<ext>` | `public/newsreels/authoritarian_overtime.mp4` | `/newsreels/authoritarian_overtime.mp4` |
| 10 | `ending_honorable_or_won` | `WON` or `ELECTION_LOST` | `ending_honorable_or_won.<ext>` | `public/newsreels/ending_honorable_or_won.mp4` | `/newsreels/ending_honorable_or_won.mp4` |
| 11 | `ending_collapse` | Any collapse ending | `ending_collapse.<ext>` | `public/newsreels/ending_collapse.mp4` | `/newsreels/ending_collapse.mp4` |

Supported raw extensions for batch compression: `.mp4`, `.mov`, `.webm`, `.mkv`.

---

## 3. Copy-Pasteable Google Flow Prompts

### 1. `inauguration`
- **Target output**: `public/newsreels/inauguration.mp4` (`/newsreels/inauguration.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Centered medium-wide tripod shot of grand 1930s European neoclassical parliament stone steps. A newly sworn Chancellor in a dark wool overcoat steps up to a centered carved stone podium, flanked by applauding cabinet dignitaries in period suits and fedora hats while press photographers' magnesium flashbulbs pop in the crowd. Solemn ceremonial gravitas and civic optimism. Keep primary action strictly centered inside the middle square safe zone, upper-right corner dark and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no readable signs.
```

### 2. `gold_suspended`
- **Target output**: `public/newsreels/gold_suspended.mp4` (`/newsreels/gold_suspended.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Centered eye-level shot inside a cavernous 1930s central bank vault lit by stark chiaroscuro overhead beams. Heavy riveted iron vault doors slowly swing shut and are sealed with a thick steel padlock across neatly stacked gleaming gold bullion bars visible in the center frame, while two uniformed bank guards stand motionless on either side. Keep primary action strictly centered inside the middle square safe zone, upper-right corner shadowed and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no readable numbers or logos.
```

### 3. `regime_fiat_boom`
- **Target output**: `public/newsreels/regime_fiat_boom.mp4` (`/newsreels/regime_fiat_boom.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Centered continuous archival camera shot starting close on high-speed 1930s rotary printing presses churning out endless uncut sheets of paper currency in the center frame, then panning smoothly to a bustling interwar stock exchange floor where suited traders wave order slips and gesture euphorically beneath tall arched windows. Keep primary action strictly centered inside the middle square safe zone, upper-right corner uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no legible text on currency or ticker boards.
```

### 4. `regime_rising_inflation`
- **Target output**: `public/newsreels/regime_rising_inflation.mp4` (`/newsreels/regime_rising_inflation.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Centered medium shot at a crowded 1930s European city street market stall. Anxious shoppers in wool coats and headscarves hand over thick, bulky bundles of paper banknotes across a wooden counter in exchange for a single loaf of bread, while the merchant inspects the stack sceptically beside a brass balance scale. Keep primary action strictly centered inside the middle square safe zone, upper-right corner uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no readable price tags.
```

### 5. `regime_price_controls`
- **Target output**: `public/newsreels/regime_price_controls.mp4` (`/newsreels/regime_price_controls.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Centered tracking shot down a quiet 1930s cobblestone shopping arcade. Stern municipal inspectors in belted trench coats and peaked caps stride down the center of the frame, pulling heavy wooden shutters closed and pressing wax seals onto shopfront doors while worried shopkeepers in aprons watch from the doorway. Keep primary action strictly centered inside the middle square safe zone, upper-right corner shadowed and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no readable shop signs.
```

### 6. `crisis_gold_run`
- **Target output**: `public/newsreels/crisis_gold_run.mp4` (`/newsreels/crisis_gold_run.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Centered hand-cranked newsreel shot of a dense, panicked crowd of depositors in 1930s fedoras, flat caps, and overcoats pressing tightly against the tall wrought-iron gates of a grand marble bank facade. Hands surge upward clutching blank bank passbooks in the center frame as uniformed bank guards brace the locked iron doors from within. Keep primary action strictly centered inside the middle square safe zone, upper-right corner dark and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no readable bank signage.
```

### 7. `crisis_empty_shelves`
- **Target output**: `public/newsreels/crisis_empty_shelves.mp4` (`/newsreels/crisis_empty_shelves.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Slow centered dolly shot moving down the narrow aisle of a dimly lit 1930s municipal provisions hall. Bare wooden shelves, overturned empty crates, and a lone swinging filament bulb frame a quiet, somber line of citizens in period coats standing patiently with empty woven baskets in the center of the aisle. Keep primary action strictly centered inside the middle square safe zone, upper-right corner shadowed and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no readable crate labels.
```

### 8. `crisis_debt_squeeze`
- **Target output**: `public/newsreels/crisis_debt_squeeze.mp4` (`/newsreels/crisis_debt_squeeze.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Centered medium-wide shot inside a shadowed timber-and-brass ministry conference hall illuminated by a single low-hanging green-shaded banker's lamp. Stern international creditors in dark three-piece suits slide thick leather-bound bond ledgers across a heavy mahogany table toward a lone, weary treasury official who bows his head in the center frame. Keep primary action strictly centered inside the middle square safe zone, upper-right corner dark and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no readable ledger text.
```

### 9. `authoritarian_overtime`
- **Target output**: `public/newsreels/authoritarian_overtime.mp4` (`/newsreels/authoritarian_overtime.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Dramatic low-angle centered shot of a grand 1930s neoclassical plaza at dusk as stark searchlight beams sweep the overcast sky. Long dark heraldic banners unfurl down tall marble columns while synchronized columns of uniformed state guards march past the central stone monument in rigid formation. Keep primary action strictly centered inside the middle square safe zone, upper-right corner dark and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no recognizable real-world political insignia.
```

### 10. `ending_honorable_or_won`
- **Target output**: `public/newsreels/ending_honorable_or_won.mp4` (`/newsreels/ending_honorable_or_won.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, silver-gelatin monochrome with warm sunlit sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Centered wide-to-medium shot of a sunlit 1930s European harbor promenade and civic square in clear morning light. Craftsmen, merchants, and families in period attire walk calmly past open, well-stocked shopfronts and moored steamships with a stately neoclassical parliament building rising in the center background. Peaceful civic stability and quiet renewal. Keep primary action strictly centered inside the middle square safe zone, upper-right corner bright sky and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no readable signs.
```

### 11. `ending_collapse`
- **Target output**: `public/newsreels/ending_collapse.mp4` (`/newsreels/ending_collapse.mp4`)
- **Duration / Aspect**: 8–10s, 16:9 (subject centered)

```text
1930s 35mm silent archival newsreel footage, high-contrast silver-gelatin monochrome with subtle warm sepia-nitrate patina, natural film grain, slight mechanical projector flicker, soft lens vignette. Somber centered shot across a deserted, rain-slicked 1930s cobblestone square in front of shuttered neoclassical ministry columns. Gusts of wind scatter hundreds of worthless paper banknotes across the wet stones in the center foreground while thin gray smoke drifts slowly across an overcast sky. Keep primary action strictly centered inside the middle square safe zone, upper-right corner overcast and uncluttered. Silent visual storytelling only, zero overlaid text, no title cards, no captions, no watermarks, no legible banknote printing.
```

---

## 4. Compression & Packaging Workflow (`ffmpeg`)

The compression script [`scripts/compressNewsreels.ts`](../scripts/compressNewsreels.ts) enforces the Newsreel runtime contract:

- Strips all audio, subtitle, data streams, and container metadata (`-map 0:v:0 -an -sn -dn -map_metadata -1`)
- Caps clip duration to `10s` (`-t 10`)
- Scales down to at most `1280×720` (`yuv420p`, `24 fps`, `libx264` Main@4.0, CRF `26`, `1200k` maxrate, `+faststart` for instant streaming)
- Probes each output with `ffprobe` to verify `audioStreams === 0`
- Writes directly into `public/newsreels/<id>.mp4` so Vite copies them verbatim to `dist/newsreels/<id>.mp4` for Firebase Hosting

### Batch-compress a folder of Google Flow downloads

Place raw downloads in a local working folder (e.g. `./raw-newsreels/`, outside `public/`) named after each canonical `NewsreelId` (`inauguration.mp4`, `gold_suspended.mov`, etc.):

```bash
# Preview what will be compressed and which IDs are still missing
npm run newsreels:compress -- --in ./raw-newsreels --dry-run

# Compress all matched clips into public/newsreels/
npm run newsreels:compress -- --in ./raw-newsreels

# Re-run later without re-encoding already-packaged clips
npm run newsreels:compress -- --in ./raw-newsreels --skip-existing
```

### Compress a single clip

```bash
npm run newsreels:compress -- --clip inauguration --file ~/Downloads/flow-inauguration.mp4
```

### Verify static bundle & runtime playback

```bash
npm run build
npm run preview
```

Confirm `dist/newsreels/<id>.mp4` is present for each packaged clip and that starting a `fiat-trap-4y` run plays `inauguration` silently with working `Skip`, `Space`, and `Esc` controls.
