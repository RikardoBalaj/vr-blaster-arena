import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const table = read("../src/audio/audio.js").match(/const SFX = \{([\s\S]*?)\n\};/)[1];
const sounds = Object.fromEntries(
  [...table.matchAll(/^\s+(\w+): \[(.*)\]/gm)].map(([, name, files]) => [name, [...files.matchAll(/"([^"]+)"/g)].map((m) => m[1])])
);

test("every sound in the table has its file", () => {
  assert.ok(Object.keys(sounds).length > 20);
  for (const file of Object.values(sounds).flat()) {
    assert.ok(existsSync(new URL(`../public/assets/audio/${file}.mp3`, import.meta.url)), `${file}.mp3 is missing`);
  }
});

test("every sound the game plays is in the table", () => {
  const src = new URL("../src/", import.meta.url);
  for (const path of readdirSync(src, { recursive: true }).filter((p) => p.endsWith(".js"))) {
    const code = readFileSync(new URL(path.replaceAll("\\", "/"), src), "utf8");
    for (const [, args] of code.matchAll(/audio\.play\(([^,;)]*)/g)) {
      for (const [, name] of args.matchAll(/"([^"]+)"/g)) assert.ok(sounds[name], `${path} plays unknown sound "${name}"`);
    }
  }
});
