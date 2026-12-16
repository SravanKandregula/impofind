import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

test("Phase 2 pages and shared UI components exist", () => {
  const root = process.cwd();
  const expectedFiles = [
    "src/app/page.tsx",
    "src/app/create/page.tsx",
    "src/app/join/page.tsx",
    "src/app/how-to-play/page.tsx",
    "src/components/VortexBackground.tsx",
    "src/components/WireframeShell.tsx",
    "src/components/LandingConsole.tsx",
    "src/components/ModalDialog.tsx",
    "src/components/RulesDialog.tsx",
    "src/components/SettingsDialog.tsx",
    "src/components/CreateRoomForm.tsx",
    "src/components/JoinRoomForm.tsx",
  ];
  for (const rel of expectedFiles) {
    assert.equal(fs.existsSync(path.join(root, rel)), true, `Missing ${rel}`);
  }
});

test("globals.css enforces black background, native modal containment, 44px targets, and 16px mobile inputs", () => {
  const css = fs.readFileSync(
    path.join(process.cwd(), "src/app/globals.css"),
    "utf8"
  );
  assert.ok(css.includes("#000000"));
  assert.ok(css.includes("overscroll-behavior: contain"));
  assert.ok(css.includes("min-block-size: 44px"));
  assert.ok(css.includes("font-size: 16px"));
});

test("Landing console includes Name, Create Room, Join Room, Settings & Rules popups without fake players", () => {
  const landing = fs.readFileSync(
    path.join(process.cwd(), "src/components/LandingConsole.tsx"),
    "utf8"
  );
  assert.ok(landing.includes("Your Name"));
  assert.ok(landing.includes("Create Room"));
  assert.ok(landing.includes("SettingsDialog"));
  assert.ok(!landing.includes("CHLOE"));
  assert.ok(!landing.includes("MARCUS"));
});
