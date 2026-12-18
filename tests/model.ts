import {
  project,
  blank,
  section,
  resolvePath,
  instructions,
} from "../ui/model";
import { strict as assert } from "node:assert";
function file(path: string, text: string, hash = "00") {
  return { path, text, time: 0, size: text.length, image: false, hash };
}
const status = file(
  "sample-status/feature.md",
  "# Feature\n## Needs your OK\n- [12-17 16:54] Choose: notes/feature/preview.md\n## Now\n- none\n## Next\n- test",
);
const other = file("sample-status/notes/feature/preview.md", "# Product");
const p = project(
  "/sample",
  { ...blank, files: [status, other], folders: ["sample-status"] },
  {},
);
assert.equal(p.requests.length, 1);
assert.deepEqual(p.requests[0].evidence, [status.path, other.path]);
assert.equal(p.team[0].status, status);
assert.deepEqual(section(status, "Now"), []);
assert.equal(resolvePath("a/b/one.md", "../test.md"), "a/test.md");
assert.equal(resolvePath("a/b/one.md", "../../../test.md"), "");
const externalTeam = file(
  ".agents/teams/dev.team.json",
  '{"lead":{"agent":"claude"},"roles":[],"candidates":[{"name":"claude"}]}',
);
const test = project(
  "/sample",
  {
    ...blank,
    files: [
      externalTeam,
      file(
        ".team/agents/lead/profile.json",
        '{"name":"Project lead","lead":true}',
      ),
      file(".team/decisions/bad.json", "{}"),
    ],
  },
  {},
);
assert.equal(test.team.length, 1);
assert.ok(test.team[0].lead);
assert.equal(test.team[0].name, "Project lead");
assert.equal(test.issues.length, 1);
assert.ok(instructions(test, test.team[0]).includes("responses/"));
console.log("PASS · status parsing, roles, evidence, malformed requests");
const status2 = {
  ...status,
  hash: "11",
  text: status.text.replace("## Now", "## Now\n- edited"),
};
assert.equal(
  project("/sample", { ...blank, files: [status2, other] }, {}).requests[0].key,
  p.requests[0].key,
);
assert.notEqual(
  project(
    "/sample",
    { ...blank, files: [status, { ...other, hash: "22" }] },
    {},
  ).requests[0].key,
  p.requests[0].key,
);
console.log(
  "PASS · unrelated status edits preserve responses, revised evidence reopens review",
);
