// Regression test for DSH issue #7: every agent preset mounts its own
// skill-filesystem provider, so the settings page view used to receive the
// same skill once per preset and list/count it N times. Aggregation must
// dedupe by directory + skill name.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const scratch = mkdtempSync(join(tmpdir(), "dsh-agent-skills-views-"));
const originalHome = process.env.HOME;
const originalUserProfile = process.env.USERPROFILE;
const originalDshHome = process.env.DSH_HOME;
const originalAgentsHome = process.env.DSH_AGENTS_HOME;
const originalBundled = process.env.DSH_BUNDLED_SKILL_DIR;

process.env.HOME = scratch;
process.env.USERPROFILE = scratch;
process.env.DSH_HOME = join(scratch, ".dsh");
delete process.env.DSH_AGENTS_HOME;
delete process.env.DSH_BUNDLED_SKILL_DIR;

try {
  const { buildView } = await import("./lib/views.js");

  const skillDir = join(scratch, ".agents", "skills", "gz-test");
  mkdirSync(skillDir, { recursive: true });
  writeFileSync(
    join(skillDir, "SKILL.md"),
    "---\nname: gz-test\ndescription: test skill\n---\nbody\n"
  );

  const candidate = {
    name: "gz-test",
    description: "test skill",
    source: "user-agents",
    provider: "filesystem",
    rank: 500,
    locator: {},
    path: join(skillDir, "SKILL.md"),
    resourceBase: { kind: "directory", path: skillDir }
  };

  const providerFor = (name) => ({
    name,
    async list() {
      return [candidate];
    },
    async get() {
      return undefined;
    }
  });

  const layerWith = (provider) => ({
    runtime: new Map(),
    providers: new Map([[provider.name, { provider, order: 1 }]])
  });

  const scoped = new Map();
  for (const id of ["standard", "ptc", "cordis"]) {
    scoped.set({ id }, layerWith(providerFor("filesystem")));
  }
  const ctx = {
    logger: { warn() {} },
    skills: {
      layers: {
        global: { runtime: new Map(), providers: new Map() },
        scoped
      }
    }
  };
  const emptyState = { version: 1, dirs: [], disabledSkills: [], disabledDirs: [] };

  const view = await buildView(ctx, emptyState);
  const root = join(scratch, ".agents", "skills");
  const dir = view.dirs.find((entry) => entry.path === root);
  assert.ok(dir, "builtin agents skills root must be present");
  assert.equal(dir.skillCount, 1, "duplicate provider reports must be counted once");
  assert.deepEqual(dir.skills, [{ name: "gz-test", description: "test skill" }]);
  assert.equal(view.counts.total, 1);

  // A custom directory reported by a live provider and scanned directly is
  // deduplicated through the same path.
  const customDir = join(scratch, "custom-skills");
  const customSkill = join(customDir, "custom-one");
  mkdirSync(customSkill, { recursive: true });
  writeFileSync(
    join(customSkill, "SKILL.md"),
    "---\nname: custom-one\ndescription: custom skill\n---\nbody\n"
  );
  const customCandidate = {
    name: "custom-one",
    description: "custom skill",
    source: "custom",
    provider: "filesystem",
    rank: 300,
    locator: {},
    path: join(customSkill, "SKILL.md"),
    resourceBase: { kind: "directory", path: customSkill }
  };
  for (const layer of scoped.values()) {
    for (const entry of layer.providers.values()) {
      entry.provider.list = async () => [candidate, customCandidate];
    }
  }
  const customView = await buildView(ctx, {
    version: 1,
    dirs: [{ path: customDir, enabled: true }],
    disabledSkills: [],
    disabledDirs: []
  });
  const custom = customView.dirs.find((entry) => entry.path === customDir);
  assert.ok(custom, "custom root must be present");
  assert.equal(custom.skillCount, 1);
  assert.deepEqual(custom.skills, [{ name: "custom-one", description: "custom skill" }]);
  assert.equal(customView.counts.total, 2);
} finally {
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  if (originalUserProfile === undefined) delete process.env.USERPROFILE;
  else process.env.USERPROFILE = originalUserProfile;
  if (originalDshHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = originalDshHome;
  if (originalAgentsHome === undefined) delete process.env.DSH_AGENTS_HOME;
  else process.env.DSH_AGENTS_HOME = originalAgentsHome;
  if (originalBundled === undefined) delete process.env.DSH_BUNDLED_SKILL_DIR;
  else process.env.DSH_BUNDLED_SKILL_DIR = originalBundled;
  rmSync(scratch, { recursive: true, force: true });
}

console.log("views tests passed");
