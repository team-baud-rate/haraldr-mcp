import { apiRequest } from "../api.js";
import { normalizeDnsDomain } from "./list-dns-records.js";

/** @typedef {import('../types.js').Tool} Tool */
/** @typedef {import('../types.js').DnssecResponse} DnssecResponse */

/** @type {Tool} */
export const getDnssec = {
  definition: {
    name: "get_dnssec",
    description:
      "Show whether DNSSEC is enabled for a domain registered through Haraldr, and list the DNSKEYs registered at the registry. DNSSEC is controlled at the registrar level (the DS record in the parent zone), separately from the domain's own DNS records. Requires a logged-in Haraldr session.",
    inputSchema: {
      type: "object",
      required: ["domain"],
      properties: {
        domain: {
          type: "string",
          description:
            "Full domain whose DNSSEC status to show, e.g. example.com.",
        },
      },
      additionalProperties: false,
    },
  },
  /**
   * Fetch and render a domain's DNSSEC status.
   *
   * @param {Record<string, unknown>} args
   * @returns {Promise<string>}
   */
  async handler(args) {
    const fqdn = normalizeDnsDomain(args.domain);
    const { data } = await apiRequest(
      `/api/domains/${encodeURIComponent(fqdn)}/dnssec`,
      { method: "GET", requireAuth: true },
    );
    return formatDnssec(fqdn, /** @type {DnssecResponse | undefined} */ (data));
  },
};

/**
 * Render a DNSSEC response as human-readable text, naming each key's role
 * (KSK/ZSK) so the consequence of a change is legible.
 *
 * @param {string} fqdn
 * @param {DnssecResponse | undefined} payload
 * @returns {string}
 */
export function formatDnssec(fqdn, payload) {
  const keys = Array.isArray(payload?.keys) ? payload.keys : [];
  if (!payload?.enabled) {
    return `DNSSEC is disabled for ${fqdn}. No DS/key data is published at the registry.`;
  }
  if (keys.length === 0) {
    return `DNSSEC is enabled for ${fqdn} (signed automatically by Haraldr DNS; no externally-supplied keys).`;
  }
  const lines = keys.map((key) => {
    const role =
      key.flags === 257
        ? "KSK"
        : key.flags === 256
          ? "ZSK"
          : `flags ${key.flags}`;
    return `  ${role}  alg=${key.alg}  protocol=${key.protocol}  pubKey=${key.pubKey ?? ""}`;
  });
  return `DNSSEC is enabled for ${fqdn}, with ${keys.length} key(s) registered:\n${lines.join("\n")}`;
}
