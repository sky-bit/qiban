import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  persistLocalBusinessLicense,
  readLocalBusinessLicense,
  removeLocalBusinessLicense,
} from "../server/localFileStorage.ts";

const rootDirectory = await fs.mkdtemp(path.join(os.tmpdir(), "qiban-local-storage-smoke-"));

try {
  const content = Buffer.from("%PDF-1.7\nlicense smoke test");
  const persisted = await persistLocalBusinessLicense({
    fileId: randomUUID(),
    originalFileName: "../营业执照.pdf",
    declaredMediaType: "application/pdf",
    content,
    rootDirectory,
  });

  assert.match(persisted.storageKey, /^licenses\/[0-9a-f-]{36}\.pdf$/);
  assert.equal(persisted.mediaType, "application/pdf");
  assert(!persisted.originalFileName.includes("../"));
  assert.deepEqual(await readLocalBusinessLicense(persisted.storageKey, rootDirectory), content);

  await removeLocalBusinessLicense(persisted.storageKey, rootDirectory);
  await assert.rejects(() => readLocalBusinessLicense(persisted.storageKey, rootDirectory));
  console.log("Local file storage smoke test passed");
} finally {
  await fs.rm(rootDirectory, { recursive: true, force: true });
}
