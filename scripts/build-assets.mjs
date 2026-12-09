// Converts the raw downloaded assets in assets-src/ into web-ready files in public/assets/.
//   - glTF/GLB: external textures embedded, unused data pruned, textures resized + WebP.
//   - Audio: OGG -> MP3 (plays on every browser, Safari included); music keeps its OGG too.
//     Needs ffmpeg on PATH. Output is committed, so deploys don't need ffmpeg.
//   - Everything else (HDRI, sky, particles, fonts) is copied.
// Run with: npm run assets
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, textureCompress } from "@gltf-transform/functions";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "assets-src");
const out = join(root, "public", "assets");

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

function target(file, ext) {
  const rel = relative(src, file);
  const dest = join(out, ext ? rel.slice(0, -extname(rel).length) + ext : rel);
  mkdirSync(dirname(dest), { recursive: true });
  return dest;
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
let models = 0;
let sounds = 0;
let copied = 0;

for (const file of walk(src)) {
  const ext = extname(file).toLowerCase();
  const rel = relative(src, file).replaceAll("\\", "/");

  if (rel.startsWith("licenses/") || rel.includes("/Textures/")) continue;

  if (ext === ".glb" || ext === ".gltf") {
    const doc = await io.read(file);
    await doc.transform(
      dedup(),
      prune(),
      textureCompress({ encoder: sharp, targetFormat: "webp", resize: [512, 512], lossless: true })
    );
    await io.write(target(file, ".glb"), doc);
    models += 1;
  } else if (ext === ".ogg") {
    const dest = target(file, ".mp3");
    const isMusic = rel.startsWith("music/");
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", "-i", file,
      ...(isMusic ? ["-b:a", "128k"] : ["-ac", "1", "-b:a", "96k"]),
      dest,
    ]);
    // Music also ships as the original OGG: it loops without the MP3 encoder gap.
    if (isMusic) copyFileSync(file, target(file));
    sounds += 1;
  } else {
    const dest = target(file);
    if (!existsSync(dest) || statSync(dest).mtimeMs < statSync(file).mtimeMs) copyFileSync(file, dest);
    copied += 1;
  }
}

console.log(`assets: ${models} models, ${sounds} sounds, ${copied} other files -> public/assets`);
