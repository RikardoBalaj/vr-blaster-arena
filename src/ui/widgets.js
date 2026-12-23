import { Rectangle } from "@babylonjs/gui/2D/controls/rectangle";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";
import { Control } from "@babylonjs/gui/2D/controls/control";

export const FONT = "Orbitron, 'Segoe UI', sans-serif";
export const CYAN = "#5ef2ff";
export const ORANGE = "#ffb347";
export const RED = "#ff4d5e";
export const GREEN = "#4dff9a";
export const VIOLET = "#a98bff";

export function text(value, size, color = "white", weight = "700") {
  const t = new TextBlock();
  t.text = value;
  t.fontFamily = FONT;
  t.fontSize = size;
  t.fontWeight = weight;
  t.color = color;
  t.resizeToFit = false;
  t.textWrapping = true;
  t.height = `${Math.round(size * 1.5)}px`;
  return t;
}

export function spacer(px) {
  const r = new Rectangle();
  r.height = `${px}px`;
  r.thickness = 0;
  return r;
}

export function bar(width, height, color) {
  const frame = new Rectangle();
  frame.width = `${width}px`;
  frame.height = `${height}px`;
  frame.thickness = 3;
  frame.color = "rgba(255,255,255,0.35)";
  frame.background = "rgba(0,0,0,0.45)";
  frame.cornerRadius = 6;
  const fill = new Rectangle();
  fill.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
  fill.width = 1;
  fill.thickness = 0;
  fill.background = color;
  fill.cornerRadius = 4;
  frame.addControl(fill);
  return { frame, fill, set: (ratio) => (fill.width = Math.max(0, Math.min(1, ratio))) };
}
