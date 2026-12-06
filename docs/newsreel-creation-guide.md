# Newsreel Video Creation Guide (`fiat-trap-4y`)

Step-by-step instructions to generate, compress, and package all **11** silent newsreel videos using the prompts and specifications in [newsreel-prompt-sheet.md](./newsreel-prompt-sheet.md).

---

## Step 1: Check Prerequisites

1. Ensure **`ffmpeg`** and **`ffprobe`** are installed and available on your `PATH` (required by [`scripts/compressNewsreels.ts`](../scripts/compressNewsreels.ts)).
2. Open a terminal in the repository root.
3. Create a working folder outside `public/` to hold your raw downloads:

   ```bash
   mkdir -p ./raw-newsreels
   ```

---

## Step 2: Generate the 11 Clips in Google Flow

Open **Google Flow** and generate each of the 11 clips using the copy-pasteable prompts in Section 3 of [newsreel-prompt-sheet.md](./newsreel-prompt-sheet.md).

For every generation, apply these settings and checks:

- **Aspect ratio**: **16:9**
- **Duration**: **8–10 seconds** (Google Flow's 8s default works well; the compression script caps output at `10s`).
- **Framing check** (before accepting a take):
  - Keep the primary subject and dramatic action **strictly centered** inside the middle `1:1` / `4:5` square safe zone (the player renders with `object-fit: cover`, so outer edges are cropped on portrait/mobile viewports).
  - Keep the **top-right corner uncluttered** (dark, shadowed, or plain sky) so the in-game `Skip` button remains legible.
- **Content check**:
  - Reject takes with **overlaid text, title cards, captions, watermarks, or legible modern signs/logos**.
  - Do not worry about generated audio—the compression pipeline strips all audio tracks.

---

## Step 3: Download & Name the Raw Files

Save each downloaded clip into `./raw-newsreels/` using the exact canonical `NewsreelId` as the filename (supported extensions: `.mp4`, `.mov`, `.webm`, `.mkv`):

1. `inauguration.<ext>`
2. `gold_suspended.<ext>`
3. `regime_fiat_boom.<ext>`
4. `regime_rising_inflation.<ext>`
5. `regime_price_controls.<ext>`
6. `crisis_gold_run.<ext>`
7. `crisis_empty_shelves.<ext>`
8. `crisis_debt_squeeze.<ext>`
9. `authoritarian_overtime.<ext>`
10. `ending_honorable_or_won.<ext>`
11. `ending_collapse.<ext>`

> **Note:** Any clip not yet present in `public/newsreels/` is silently bypassed at runtime, so you can generate and package clips incrementally.

---

## Step 4: Compress & Package into `public/newsreels/`

Run [`scripts/compressNewsreels.ts`](../scripts/compressNewsreels.ts) via npm. It automatically strips audio/subtitles/metadata, caps duration to `10s`, scales to at most `1280×720` (`24 fps`, `yuv420p`, `libx264` Main@4.0, CRF `26`, `1200k` maxrate, `+faststart`), verifies `audioStreams === 0` with `ffprobe`, and writes to `public/newsreels/<id>.mp4`.

### Option A — Batch compress all files in `./raw-newsreels/`

```bash
# 1. Preview what will be compressed and which IDs are still missing
npm run newsreels:compress -- --in ./raw-newsreels --dry-run

# 2. Compress all matched clips into public/newsreels/
npm run newsreels:compress -- --in ./raw-newsreels

# 3. (Optional) On later runs, skip clips already in public/newsreels/
npm run newsreels:compress -- --in ./raw-newsreels --skip-existing
```

### Option B — Compress a single clip directly

```bash
npm run newsreels:compress -- --clip inauguration --file ~/Downloads/flow-inauguration.mp4
```

---

## Step 5: Verify the Build & In-Game Playback

1. Build and preview the production bundle:

   ```bash
   npm run build
   npm run preview
   ```

2. Confirm that `dist/newsreels/<id>.mp4` exists for each packaged clip.
3. Open the preview URL in your browser, start a `fiat-trap-4y` run, and confirm that `inauguration` plays silently edge-to-edge and responds to `Skip`, `Space`, and `Esc`.
