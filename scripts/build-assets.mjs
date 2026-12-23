// Converts the raw downloaded assets in assets-src/ into web-ready files in public/assets/.
//   - glTF/GLB: external textures embedded, unused data pruned, textures resized + WebP.
//     Robots and guns ship with 4-7 flat-colour materials each; those are baked into vertex colours
//     so a robot costs two or three draw calls instead of up to eleven.
//   - Audio: OGG -> MP3 (plays on every browser, Safari included); music keeps its OGG too.
//     Needs ffmpeg on PATH. Output is committed, so deploys don't need ffmpeg.
//   - Sky: colour-graded towards violet/teal. Icons: SVG -> white-on-transparent PNG.
//   - Everything else is copied.
// Only files newer than their output are rebuilt; pass --force to rebuild everything.
// Run with: npm run assets
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, joinPrimitives, prune, textureCompress } from "@gltf-transform/functions";
import sharp from "sharp";

const run = promisify(execFile);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "assets-src");
const out = join(root, "public", "assets");
const force = process.argv.includes("--force");
const SKY_GRADE = "colorbalance=rs=0:gs=-0.06:bs=0.16:rm=-0.02:gm=-0.12:bm=0.24:rh=0:gh=-0.04:bh=0.1,eq=contrast=1.35:brightness=-0.13:saturation=1.35";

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

const stale = (file, dest) => force || !existsSync(dest) || statSync(dest).mtimeMs < statSync(file).mtimeMs;

/** Moves each flat material's colour into COLOR_0 and joins the primitives; the red eye stays separate so it can glow. */
function bakeFlatMaterials(doc) {
  const rootNode = doc.getRoot();
  const buffer = rootNode.listBuffers()[0];
  const body = doc.createMaterial("Body").setRoughnessFactor(0.55).setMetallicFactor(0.15);
  for (const mesh of rootNode.listMeshes()) {
    const bodyPrims = [];
    for (const prim of mesh.listPrimitives()) {
      for (const name of prim.listSemantics()) {
        if (/^(TEXCOORD|TANGENT|COLOR)/.test(name)) prim.setAttribute(name, null);
      }
      const material = prim.getMaterial();
      const [r, g, b] = material ? material.getBaseColorFactor() : [1, 1, 1];
      if (r > 0.7 && g < 0.05 && b < 0.05) {
        material.setName("Eye");
        continue;
      }
      const count = prim.getAttribute("POSITION").getCount();
      const colors = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) colors.set([r, g, b], i * 3);
      prim.setAttribute("COLOR_0", doc.createAccessor().setType("VEC3").setArray(colors).setBuffer(buffer));
      prim.setMaterial(body);
      bodyPrims.push(prim);
    }
    if (bodyPrims.length > 1) {
      const joined = joinPrimitives(bodyPrims);
      for (const prim of bodyPrims) prim.dispose();
      mesh.addPrimitive(joined);
    }
  }
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const built = { models: 0, sounds: 0, other: 0 };

async function build(file) {
  const ext = extname(file).toLowerCase();
  const rel = relative(src, file).replaceAll("\\", "/");
  if (rel.startsWith("licenses/") || rel.includes("/Textures/")) return;

  if (ext === ".glb" || ext === ".gltf") {
    const dest = target(file, ".glb");
    if (!stale(file, dest)) return;
    const doc = await io.read(file);
    if (/quaternius-(robots|guns)\//.test(rel)) bakeFlatMaterials(doc);
    await doc.transform(
      dedup(),
      prune(),
      textureCompress({ encoder: sharp, targetFormat: "webp", resize: [512, 512], lossless: true })
    );
    await io.write(dest, doc);
    built.models += 1;
  } else if (ext === ".ogg") {
    const dest = target(file, ".mp3");
    if (!stale(file, dest)) return;
    const isMusic = rel.startsWith("music/");
    await run("ffmpeg", ["-y", "-loglevel", "error", "-i", file, ...(isMusic ? ["-b:a", "128k"] : ["-ac", "1", "-b:a", "96k"]), dest]);
    // Music also ships as the original OGG: it loops without the MP3 encoder gap.
    if (isMusic) copyFileSync(file, target(file));
    built.sounds += 1;
  } else if (ext === ".svg") {
    const dest = target(file, ".png");
    if (!stale(file, dest)) return;
    // game-icons.net files are a white glyph on a black square; drop the square.
    const glyph = readFileSync(file, "utf8").replace(/<path d="M0 0h512v512H0z"\s*\/>/, "").replace("<svg ", '<svg fill="#fff" ');
    await sharp(Buffer.from(glyph)).resize(192, 192).png({ palette: true }).toFile(dest);
    built.other += 1;
  } else if (rel.startsWith("particles/")) {
    const dest = target(file);
    if (!stale(file, dest)) return;
    // Some of the sprites are white on opaque black; turn their brightness into alpha.
    const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (data[3] === 255 && data[0] + data[1] + data[2] < 12) {
      for (let i = 0; i < data.length; i += 4) {
        data[i + 3] = Math.max(data[i], data[i + 1], data[i + 2]);
        data[i] = data[i + 1] = data[i + 2] = 255;
      }
      await sharp(data, { raw: info }).resize(256, 256).png().toFile(dest);
    } else {
      copyFileSync(file, dest);
    }
    built.other += 1;
  } else {
    const dest = target(file);
    if (!stale(file, dest)) return;
    if (rel.startsWith("hdri/") && ext === ".jpg") {
      await run("ffmpeg", ["-y", "-loglevel", "error", "-i", file, "-vf", SKY_GRADE, "-q:v", "4", dest]);
    } else {
      copyFileSync(file, dest);
    }
    built.other += 1;
  }
}

const queue = walk(src);
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (queue.length) await build(queue.shift());
  })
);
console.log(`assets: rebuilt ${built.models} models, ${built.sounds} sounds, ${built.other} other files -> public/assets`);
