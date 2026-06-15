import assert from "node:assert/strict";
import test from "node:test";

import { getDnssec, formatDnssec } from "../src/tools/get-dnssec.js";

test("get_dnssec exposes tool metadata", () => {
  assert.equal(getDnssec.definition.name, "get_dnssec");
  assert.deepEqual(getDnssec.definition.inputSchema.required, ["domain"]);
});

test("formatDnssec reports a disabled domain", () => {
  const text = formatDnssec("example.com", { enabled: false, keys: [] });
  assert.match(text, /DNSSEC is disabled for example\.com/);
});

test("formatDnssec reports auto-signed (enabled, no keys)", () => {
  const text = formatDnssec("example.com", { enabled: true, keys: [] });
  assert.match(text, /enabled for example\.com/);
  assert.match(text, /signed automatically/);
});

test("formatDnssec names key roles and shows the public key", () => {
  const text = formatDnssec("example.com", {
    enabled: true,
    keys: [{ flags: 257, alg: 13, protocol: 3, pubKey: "AwEAAc-key-data" }],
  });
  assert.match(text, /1 key\(s\) registered/);
  assert.match(text, /KSK/);
  assert.match(text, /alg=13/);
  assert.match(text, /AwEAAc-key-data/);
});

test("formatDnssec falls back gracefully on a missing payload", () => {
  const text = formatDnssec("example.com", undefined);
  assert.match(text, /DNSSEC is disabled for example\.com/);
});
