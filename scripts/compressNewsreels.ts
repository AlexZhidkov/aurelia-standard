import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { extname, join, parse, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { NEWSREEL_CATALOG, type NewsreelId } from "../src/newsreel.ts";

export const DEFAULT_OUT_DIR = resolve(process.cwd(), "public/newsreels");
export const SUPPORTED_EXTENSIONS = new Set([".mp4", ".mov", ".webm", ".mkv"]);

export type CliOptions =
  | { mode: "help" }
  | {
      mode: "batch";
      inDir: string;
      outDir: string;
      dryRun: boolean;
      skipExisting: boolean;
    }
  | {
      mode: "single";
      clipId: NewsreelId;
      filePath: string;
      outDir: string;
      dryRun: boolean;
    };

export interface VideoProbeResult {
  videoStreams: number;
  audioStreams: number;
  codecName: string | null;
  pixFmt: string | null;
  width: number;
  height: number;
  durationSeconds: number;
  sizeBytes: number;
}

export interface CompressClipResult {
  clipId: NewsreelId;
  inputPath: string;
  outputPath: string;
  dryRun: boolean;
  skipped: boolean;
  probe: VideoProbeResult | null;
}

export function isNewsreelId(value: string): value is NewsreelId {
  return Object.prototype.hasOwnProperty.call(NEWSREEL_CATALOG, value);
}

export function getCanonicalNewsreelIds(): NewsreelId[] {
  return Object.keys(NEWSREEL_CATALOG) as NewsreelId[];
}

/**
 * Resolves the static output path for a canonical Newsreel ID from NEWSREEL_CATALOG.
 */
export function resolveOutputPath(
  clipId: NewsreelId,
  outDir: string = DEFAULT_OUT_DIR,
): string {
  const spec = NEWSREEL_CATALOG[clipId];
  const relativeName = spec.src.replace(/^\/newsreels\//, "");
  return join(outDir, relativeName);
}

/**
 * Builds deterministic ffmpeg arguments that strip all audio/metadata, cap duration
 * to 10s, scale down to <=1280x720, and encode a faststart H.264 MP4.
 */
export function buildFfmpegArgs(inputPath: string, outputPath: string): string[] {
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    inputPath,
    "-map",
    "0:v:0",
    "-an",
    "-sn",
    "-dn",
    "-map_metadata",
    "-1",
    "-t",
    "10",
    "-vf",
    "scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    "-r",
    "24",
    "-c:v",
    "libx264",
    "-profile:v",
    "main",
    "-level:v",
    "4.0",
    "-pix_fmt",
    "yuv420p",
    "-preset",
    "slow",
    "-crf",
    "26",
    "-maxrate",
    "1200k",
    "-bufsize",
    "2400k",
    "-movflags",
    "+faststart",
    outputPath,
  ];
}

interface FfprobeStream {
  codec_type?: string;
  codec_name?: string;
  pix_fmt?: string;
  width?: number;
  height?: number;
  duration?: string;
}

interface FfprobeJson {
  streams?: FfprobeStream[];
  format?: {
    duration?: string;
    size?: string;
  };
}

/**
 * Probes a video file with ffprobe and returns stream counts, dimensions, duration, and size.
 */
export function probeVideo(filePath: string): VideoProbeResult {
  const stdout = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-print_format",
      "json",
      "-show_streams",
      "-show_format",
      filePath,
    ],
    { encoding: "utf8" },
  );

  const parsed = JSON.parse(stdout) as FfprobeJson;
  const streams = parsed.streams ?? [];
  const videoStreamList = streams.filter((s) => s.codec_type === "video");
  const audioStreamList = streams.filter((s) => s.codec_type === "audio");
  const primaryVideo = videoStreamList[0];

  const durationRaw = parsed.format?.duration ?? primaryVideo?.duration ?? "0";
  const durationSeconds = Number(durationRaw) || 0;
  const sizeBytes = statSync(filePath).size;

  return {
    videoStreams: videoStreamList.length,
    audioStreams: audioStreamList.length,
    codecName: primaryVideo?.codec_name ?? null,
    pixFmt: primaryVideo?.pix_fmt ?? null,
    width: primaryVideo?.width ?? 0,
    height: primaryVideo?.height ?? 0,
    durationSeconds,
    sizeBytes,
  };
}

function readNextFlagValue(argv: string[], index: number, flag: string): string {
  const next = argv[index + 1];
  if (!next || next.startsWith("--")) {
    throw new Error(`Missing value for ${flag}`);
  }
  return next;
}

/**
 * Parses CLI flags for batch mode (--in) or single-clip mode (--clip --file).
 */
export function parseCliArgs(argv: string[]): CliOptions {
  if (argv.includes("--help") || argv.includes("-h")) {
    return { mode: "help" };
  }

  let inDir: string | undefined;
  let outDir = DEFAULT_OUT_DIR;
  let clipArg: string | undefined;
  let fileArg: string | undefined;
  let dryRun = false;
  let skipExisting = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--in") {
      inDir = resolve(process.cwd(), readNextFlagValue(argv, i, "--in"));
      i++;
    } else if (arg === "--out") {
      outDir = resolve(process.cwd(), readNextFlagValue(argv, i, "--out"));
      i++;
    } else if (arg === "--clip") {
      clipArg = readNextFlagValue(argv, i, "--clip");
      i++;
    } else if (arg === "--file") {
      fileArg = resolve(process.cwd(), readNextFlagValue(argv, i, "--file"));
      i++;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--skip-existing") {
      skipExisting = true;
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (inDir && (clipArg || fileArg)) {
    throw new Error("Cannot combine batch (--in) and single-clip (--clip/--file) flags");
  }

  if (clipArg !== undefined) {
    if (!isNewsreelId(clipArg)) {
      throw new Error(
        `Unknown Newsreel ID "${clipArg}". Expected one of: ${getCanonicalNewsreelIds().join(", ")}`,
      );
    }
    if (!fileArg) {
      throw new Error("Single-clip mode requires --file <inputFile> alongside --clip");
    }
    return {
      mode: "single",
      clipId: clipArg,
      filePath: fileArg,
      outDir,
      dryRun,
    };
  }

  if (fileArg !== undefined) {
    throw new Error("Single-clip mode requires --clip <newsreelId> alongside --file");
  }

  if (!inDir) {
    throw new Error("Missing required --in <rawDir> (for batch) or --clip <id> --file <path>");
  }

  return {
    mode: "batch",
    inDir,
    outDir,
    dryRun,
    skipExisting,
  };
}

/**
 * Scans a raw directory for files whose stem matches a canonical NewsreelId.
 */
export function scanRawDirectory(inDir: string): {
  matched: Map<NewsreelId, string>;
  missing: NewsreelId[];
} {
  if (!existsSync(inDir)) {
    throw new Error(`Input directory does not exist: ${inDir}`);
  }

  const matched = new Map<NewsreelId, string>();
  const entries = readdirSync(inDir, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const ext = extname(entry.name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) continue;

    const stem = parse(entry.name).name;
    if (!isNewsreelId(stem)) continue;

    const fullPath = join(inDir, entry.name);
    if (matched.has(stem)) {
      throw new Error(
        `Ambiguous duplicate raw files for "${stem}": ${matched.get(stem)} and ${fullPath}`,
      );
    }
    matched.set(stem, fullPath);
  }

  const missing = getCanonicalNewsreelIds().filter((id) => !matched.has(id));
  return { matched, missing };
}

/**
 * Compresses a single raw clip into a silent web-optimized MP4 at the canonical path.
 */
export function compressNewsreelClip(
  clipId: NewsreelId,
  inputPath: string,
  outDir: string = DEFAULT_OUT_DIR,
  options: { dryRun?: boolean; skipExisting?: boolean } = {},
): CompressClipResult {
  if (!existsSync(inputPath)) {
    throw new Error(`Input file does not exist: ${inputPath}`);
  }

  const outputPath = resolveOutputPath(clipId, outDir);
  const dryRun = Boolean(options.dryRun);

  if (options.skipExisting && existsSync(outputPath)) {
    return {
      clipId,
      inputPath,
      outputPath,
      dryRun,
      skipped: true,
      probe: null,
    };
  }

  if (dryRun) {
    return {
      clipId,
      inputPath,
      outputPath,
      dryRun: true,
      skipped: false,
      probe: null,
    };
  }

  mkdirSync(outDir, { recursive: true });
  const args = buildFfmpegArgs(inputPath, outputPath);
  execFileSync("ffmpeg", args, { stdio: "inherit" });

  const probe = probeVideo(outputPath);
  if (probe.audioStreams !== 0) {
    throw new Error(`Expected 0 audio streams in ${outputPath}, found ${probe.audioStreams}`);
  }
  if (probe.codecName !== "h264" || probe.pixFmt !== "yuv420p") {
    throw new Error(
      `Expected h264/yuv420p output in ${outputPath}, got ${probe.codecName ?? "unknown"}/${probe.pixFmt ?? "unknown"}`,
    );
  }

  return {
    clipId,
    inputPath,
    outputPath,
    dryRun: false,
    skipped: false,
    probe,
  };
}

function formatProbeSummary(probe: VideoProbeResult): string {
  const kb = (probe.sizeBytes / 1024).toFixed(1);
  return `${probe.width}x${probe.height}, ${probe.durationSeconds.toFixed(2)}s, ${kb} KB, audio=${probe.audioStreams}`;
}

function printUsage(): void {
  const ids = getCanonicalNewsreelIds().join("\n  - ");
  console.log(`Usage:
  Batch mode:
    npm run newsreels:compress -- --in <rawDir> [--out <outDir>] [--dry-run] [--skip-existing]

  Single-clip mode:
    npm run newsreels:compress -- --clip <newsreelId> --file <inputFile> [--out <outDir>] [--dry-run]

Canonical Newsreel IDs (11):
  - ${ids}`);
}

function logClipResult(result: CompressClipResult): void {
  if (result.skipped) {
    console.log(`[skip] ${result.clipId} (already exists at ${result.outputPath})`);
  } else if (result.dryRun) {
    console.log(`[dry-run] ${result.clipId}: ${result.inputPath} -> ${result.outputPath}`);
  } else {
    console.log(
      `[ok] ${result.clipId} -> ${result.outputPath} (${result.probe ? formatProbeSummary(result.probe) : "done"})`,
    );
  }
}

function main(): void {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.mode === "help") {
    printUsage();
    return;
  }

  if (options.mode === "single") {
    const result = compressNewsreelClip(options.clipId, options.filePath, options.outDir, {
      dryRun: options.dryRun,
    });
    logClipResult(result);
    return;
  }

  const { matched, missing } = scanRawDirectory(options.inDir);
  console.log(`Found ${matched.size}/${getCanonicalNewsreelIds().length} raw Newsreel clips in ${options.inDir}`);

  for (const id of getCanonicalNewsreelIds()) {
    const inputPath = matched.get(id);
    if (!inputPath) continue;
    const result = compressNewsreelClip(id, inputPath, options.outDir, {
      dryRun: options.dryRun,
      skipExisting: options.skipExisting,
    });
    logClipResult(result);
  }

  if (missing.length > 0) {
    console.log(`Missing raw clips (${missing.length}): ${missing.join(", ")}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
