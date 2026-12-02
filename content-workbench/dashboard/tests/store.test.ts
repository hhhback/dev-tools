import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mutate, readState } from "../lib/store";
import { importData } from "../lib/domain";
test("local transaction rolls back invalid multi-source import and serializes concurrent writes", async () => {
  const cwd = process.cwd(),
    dir = await mkdtemp(path.join(os.tmpdir(), "honey-store-"));
  Object.assign(process.env, { NODE_ENV: "development", LOCAL_DEMO: "1" });
  delete process.env.VERCEL;
  process.chdir(dir);
  try {
    await assert.rejects(
      mutate((s) =>
        importData(
          s,
          {
            schemaVersion: 1,
            sources: [
              {
                key: "a",
                url: "https://example.org/a",
                title: "a",
                text: "body",
              },
              {
                key: "b",
                url: "https://example.org/a",
                title: "different group for the same URL",
                group: "owner",
                text: "body",
              },
            ],
          },
          "tester",
        ),
      ),
    );
    assert.equal((await readState()).data.sources.length, 0);
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        mutate((s) => {
          s.notes.push({
            id: String(i),
            targetId: "test",
            text: "test",
            author: "test",
            createdAt: "",
          });
        }),
      ),
    );
    const snapshot = await readState();
    assert.equal(snapshot.data.notes.length, 8);
    assert.equal(snapshot.revision, 8);
    const backup = JSON.parse(await readFile(".data/workspace.json", "utf8"));
    assert.deepEqual(backup, snapshot);
  } finally {
    process.chdir(cwd);
    await rm(dir, { recursive: true, force: true });
  }
});
