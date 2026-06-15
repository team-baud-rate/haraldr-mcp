import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { updateDnssec } from "../src/tools/update-dnssec.js";

test("update_dnssec exposes tool metadata", () => {
  assert.equal(updateDnssec.definition.name, "update_dnssec");
  assert.deepEqual(updateDnssec.definition.inputSchema.required, [
    "domain",
    "enabled",
  ]);
});

test("update_dnssec rejects a non-boolean enabled", async () => {
  await withTempConfig(async (configHome) => {
    await writeSession(configHome);
    await assert.rejects(
      () => updateDnssec.handler({ domain: "example.com" }),
      /enabled/,
    );
  });
});

test("update_dnssec requires a saved session", async () => {
  await withTempConfig(async () => {
    await assert.rejects(
      () => updateDnssec.handler({ domain: "example.com", enabled: false }),
      /Not logged in/,
    );
  });
});

test("update_dnssec disable sends enabled:false and reports the registry withdrawal", async () => {
  await withTempConfig(async (configHome) => {
    await writeSession(configHome);
    const calls = [];
    const originalFetch = globalThis.fetch;
    process.env.HARALDR_API_URL = "https://api.example.test";
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, method: init.method, body: JSON.parse(init.body) });
      return new Response(
        JSON.stringify({ ok: true, fqdn: "example.com", enabled: false, keys: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    try {
      const text = await updateDnssec.handler({
        domain: "example.com",
        enabled: false,
      });

      assert.equal(calls.length, 1);
      assert.equal(
        calls[0].url,
        "https://api.example.test/api/domains/example.com/dnssec",
      );
      assert.equal(calls[0].method, "PUT");
      assert.deepEqual(calls[0].body, { enabled: false });
      assert.match(text, /DNSSEC disabled for example\.com/);
      assert.match(text, /withdraw the DS record/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("update_dnssec enable forwards the supplied keys", async () => {
  await withTempConfig(async (configHome) => {
    await writeSession(configHome);
    const calls = [];
    const key = { flags: 257, alg: 13, pubKey: "AwEAAc-key-data" };
    const originalFetch = globalThis.fetch;
    process.env.HARALDR_API_URL = "https://api.example.test";
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, method: init.method, body: JSON.parse(init.body) });
      return new Response(
        JSON.stringify({
          ok: true,
          fqdn: "example.com",
          enabled: true,
          keys: [{ flags: 257, alg: 13, protocol: 3, pubKey: "AwEAAc-key-data" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    try {
      const text = await updateDnssec.handler({
        domain: "example.com",
        enabled: true,
        keys: [key],
      });

      assert.deepEqual(calls[0].body, { enabled: true, keys: [key] });
      assert.match(text, /DNSSEC enabled for example\.com/);
      assert.match(text, /KSK/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("update_dnssec enable with no keys omits the keys field", async () => {
  await withTempConfig(async (configHome) => {
    await writeSession(configHome);
    const calls = [];
    const originalFetch = globalThis.fetch;
    process.env.HARALDR_API_URL = "https://api.example.test";
    globalThis.fetch = async (url, init = {}) => {
      calls.push({ url, method: init.method, body: JSON.parse(init.body) });
      return new Response(
        JSON.stringify({ ok: true, fqdn: "example.com", enabled: true, keys: [] }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    };

    try {
      await updateDnssec.handler({ domain: "example.com", enabled: true });
      assert.deepEqual(calls[0].body, { enabled: true });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

test("update_dnssec surfaces dnssec_keys_required as an actionable result", async () => {
  await withTempConfig(async (configHome) => {
    await writeSession(configHome);
    const originalFetch = globalThis.fetch;
    process.env.HARALDR_API_URL = "https://api.example.test";
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: "dnssec_keys_required",
            message:
              "example.com delegates to custom nameservers, so enabling DNSSEC requires at least one DNSKEY. Provide keys from your DNS provider, or reset the domain to Haraldr DNS first.",
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );

    try {
      const text = await updateDnssec.handler({
        domain: "example.com",
        enabled: true,
      });
      assert.match(text, /requires at least one DNSKEY/);
      assert.match(text, /Re-run update_dnssec/);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

async function withTempConfig(fn) {
  const originalConfigHome = process.env.XDG_CONFIG_HOME;
  const originalApiUrl = process.env.HARALDR_API_URL;
  const configHome = await fs.mkdtemp(
    path.join(os.tmpdir(), "haraldr-mcp-test-"),
  );
  process.env.XDG_CONFIG_HOME = configHome;
  delete process.env.HARALDR_API_URL;
  try {
    await fn(configHome);
  } finally {
    if (originalConfigHome === undefined) {
      delete process.env.XDG_CONFIG_HOME;
    } else {
      process.env.XDG_CONFIG_HOME = originalConfigHome;
    }
    if (originalApiUrl === undefined) {
      delete process.env.HARALDR_API_URL;
    } else {
      process.env.HARALDR_API_URL = originalApiUrl;
    }
    await fs.rm(configHome, { recursive: true, force: true });
  }
}

async function writeSession(configHome) {
  const dir = path.join(configHome, "haraldr");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, "session.json"),
    JSON.stringify({
      cookie: "harldr_session=session-token",
      email: "person@example.com",
    }),
  );
}
