import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { NEWSREEL_CATALOG, type NewsreelId } from "../src/newsreel.ts";
import {
  buildFfmpegArgs,
  compressNewsreelClip,
  parseCliArgs,
  probeVideo,
  resolveOutputPath,
} from "./compressNewsreels.ts";

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe("parseCliArgs", () => {
  it("parses batch mode flags with defaults", () => {
    const parsed = parseCliArgs(["--in", "./raw-clips"]);
    expect(parsed).toEqual({
      mode: "batch",
      inDir: resolve(process.cwd(), "./raw-clips"),
      outDir: resolve(process.cwd(), "public/newsreels"),
      dryRun: false,
      skipExisting: false,
    });
  });

  it("parses single-clip mode flags", () => {
    const parsed = parseCliArgs([
      "--clip",
      "inauguration",
      "--file",
      "/tmp/raw.mov",
      "--out",
      "/tmp/out",
      "--dry-run",
    ]);
    expect(parsed).toEqual({
      mode: "single",
      clipId: "inauguration",
      filePath: resolve(process.cwd(), "/tmp/raw.mov"),
      outDir: resolve(process.cwd(), "/tmp/out"),
      dryRun: true,
    });
  });

  it("rejects unknown clip IDs and missing required flags", () => {
    expect(() =>
      parseCliArgs(["--clip", "not_a_real_clip", "--file", "a.mp4"]),
    ).toThrow(/Unknown Newsreel ID/);
    expect(() => parseCliArgs([])).toThrow(/Missing required/);
    expect(() => parseCliArgs(["--clip", "inauguration"])).toThrow(/--file/);
  });
});

describe("resolveOutputPath", () => {
  it("maps every canonical NewsreelId to <outDir>/<id>.mp4 matching NEWSREEL_CATALOG", () => {
    const outDir = "/tmp/public/newsreels";
    const ids = Object.keys(NEWSREEL_CATALOG) as NewsreelId[];
    expect(ids).toHaveLength(11);

    for (const id of ids) {
      const expectedSuffix = NEWSREEL_CATALOG[id].src.replace(/^\/newsreels\//, "");
      expect(expectedSuffix).toBe(`${id}.mp4`);
      expect(resolveOutputPath(id, outDir)).toBe(join(outDir, `${id}.mp4`));
    }
  });
});

describe("buildFfmpegArgs", () => {
  it("strips audio/metadata, caps duration to 10s, scales, and outputs faststart H.264 MP4", () => {
    const args = buildFfmpegArgs("/tmp/in.mov", "/tmp/out.mp4");

    expect(args).toContain("-an");
    expect(args).toContain("-sn");
    expect(args).toContain("-dn");
    expect(args).toContain("-map");
    expect(args[args.indexOf("-map") + 1]).toBe("0:v:0");
    expect(args).toContain("-map_metadata");
    expect(args[args.indexOf("-map_metadata") + 1]).toBe("-1");
    expect(args[args.indexOf("-t") + 1]).toBe("10");
    expect(args[args.indexOf("-c:v") + 1]).toBe("libx264");
    expect(args[args.indexOf("-pix_fmt") + 1]).toBe("yuv420p");
    expect(args[args.indexOf("-movflags") + 1]).toBe("+faststart");
    expect(args[args.indexOf("-vf") + 1]).toContain("scale=w='min(1280,iw)':h='min(720,ih)'");
    expect(args[args.length - 1]).toBe("/tmp/out.mp4");
  });
});

describe("compressNewsreelClip (ffmpeg/ffprobe integration)", () => {
  it("strips audio, scales 1080p input down to <=1280x720, and writes valid silent H.264 MP4", () => {
    const workDir = createTempDir("newsreel-test-");
    const rawFile = join(workDir, "raw_inauguration.mp4");
    const outDir = join(workDir, "out");

    // Synthesize a 2-second 1920x1080 video with an audio track.
    execFileSync("ffmpeg", [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "testsrc=duration=2:size=1920x1080:rate=30",
      "-f",
      "lavfi",
      "-i",
      "sine=frequency=440:duration=2",
      "-c:v",
      "libx264",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      rawFile,
    ]);

    const result = compressNewsreelClip("inauguration", rawFile, outDir);
    expect(result.outputPath).toBe(join(outDir, "inauguration.mp4"));
    expect(existsSync(result.outputPath)).toBe(true);

    const probe = probeVideo(result.outputPath);
    expect(probe.audioStreams).toBe(0);
    expect(probe.videoStreams).toBe(1);
    expect(probe.codecName).toBe("h264");
    expect(probe.pixFmt).toBe("yuv420p");
    expect(probe.width).toBeLessThanOrEqual(1280);
    expect(probe.height).toBeLessThanOrEqual(720);
    expect(probe.durationSeconds).toBeLessThanOrEqual(10);
    expect(probe.sizeBytes).toBeGreaterThan(0);
  });
});

describe("docs/newsreel-prompt-sheet.md", () => {
  it("documents every canonical NewsreelId and its exact static target paths", () => {
    const sheetPath = resolve(process.cwd(), "docs/newsreel-prompt-sheet.md");
    expect(existsSync(sheetPath)).toBe(true);

    const content = readFileSync(sheetPath, "utf8");
    const ids = Object.keys(NEWSREEL_CATALOG) as NewsreelId[];
    expect(ids).toHaveLength(11);

    for (const id of ids) {
      expect(content).toContain(id);
      expect(content).toContain(`public/newsreels/${id}.mp4`);
      expect(content).toContain(NEWSREEL_CATALOG[id].src);
    }
  });
});
