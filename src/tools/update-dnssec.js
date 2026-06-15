import { ApiError, apiRequest } from "../api.js";
import { normalizeDnsDomain } from "./list-dns-records.js";
import { formatDnssec } from "./get-dnssec.js";

/** @typedef {import('../types.js').Tool} Tool */
/** @typedef {import('../types.js').DnssecResponse} DnssecResponse */

/** @type {Tool} */
export const updateDnssec = {
  definition: {
    name: "update_dnssec",
    description:
      "Enable or disable DNSSEC for a domain registered through Haraldr. Set `enabled: false` to turn DNSSEC off — this withdraws the DS/key data from the registry, which is the fix when a stale DS record is left behind after moving a domain's DNS to another provider (e.g. Cloudflare) and DNSSEC validation starts failing (SERVFAIL). Set `enabled: true` to turn it on: a domain on custom nameservers requires the DNSKEY(s) from your DNS provider via `keys`, while a domain on Haraldr DNS is signed automatically (omit `keys`). Requires a logged-in Haraldr session.",
    inputSchema: {
      type: "object",
      required: ["domain", "enabled"],
      properties: {
        domain: {
          type: "string",
          description: "Full domain whose DNSSEC to change, e.g. example.com.",
        },
        enabled: {
          type: "boolean",
          description: "True to enable DNSSEC, false to disable it.",
        },
        keys: {
          type: "array",
          maxItems: 4,
          description:
            "DNSKEYs to register, required when enabling DNSSEC on a domain that uses custom nameservers. Omit for domains on Haraldr DNS (auto-signed) or when disabling.",
          items: {
            type: "object",
            required: ["flags", "alg", "pubKey"],
            properties: {
              flags: {
                type: "number",
                description: "DNSKEY flags: 257 (KSK) or 256 (ZSK).",
              },
              alg: {
                type: "number",
                description:
                  "DNSSEC algorithm number, e.g. 13 (ECDSA P-256) or 8 (RSA/SHA-256).",
              },
              protocol: {
                type: "number",
                description: "DNSKEY protocol — always 3 (the default).",
              },
              pubKey: {
                type: "string",
                description:
                  "Base64-encoded DNSKEY public key (the key itself, not a DS digest).",
              },
            },
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  /**
   * Enable or disable DNSSEC for a domain.
   *
   * @param {Record<string, unknown>} args
   * @returns {Promise<string>}
   */
  async handler(args) {
    const fqdn = normalizeDnsDomain(args.domain);
    if (typeof args.enabled !== "boolean") {
      throw new Error(
        "Provide `enabled` (boolean): true to enable DNSSEC, false to disable it.",
      );
    }

    /** @type {Record<string, unknown>} */
    const body = { enabled: args.enabled };
    if (args.enabled && Array.isArray(args.keys) && args.keys.length > 0) {
      body.keys = args.keys;
    }

    let data;
    try {
      ({ data } = await apiRequest(
        `/api/domains/${encodeURIComponent(fqdn)}/dnssec`,
        { method: "PUT", body, requireAuth: true },
      ));
    } catch (err) {
      // Enabling on custom nameservers needs explicit keys. Surface that as a
      // normal, actionable result rather than a hard error so the user can
      // supply the keys and re-run.
      if (err instanceof ApiError && err.code === "dnssec_keys_required") {
        return `${err.message}\n\nRe-run update_dnssec with the DNSKEY(s) from your DNS provider in \`keys\`.`;
      }
      throw err;
    }

    const payload = /** @type {DnssecResponse | undefined} */ (data);
    const header = args.enabled
      ? `DNSSEC enabled for ${fqdn}.`
      : `DNSSEC disabled for ${fqdn}. The registry will withdraw the DS record; validating resolvers should stop returning SERVFAIL once the change propagates (minutes to hours).`;
    return `${header}\n\n${formatDnssec(fqdn, payload)}`;
  },
};
