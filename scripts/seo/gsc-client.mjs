/**
 * Minimal Google Search Console client.
 *
 * Search Console does not accept API keys: every endpoint identifies a user,
 * so this authenticates as a service account with the read-only webmasters
 * scope. A JWT is signed with the account's private key and exchanged for an
 * access token, which keeps the script dependency-free (node:crypto only).
 *
 * The service account must be added as a user on the property in the Search
 * Console UI. "Restricted" is enough for everything here.
 *
 * Environment:
 *   GSC_SERVICE_ACCOUNT_JSON  path to the downloaded key file, or the JSON itself
 *   GSC_SITE                  property, e.g. sc-domain:giveback.guide (optional)
 */

import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const API = "https://searchconsole.googleapis.com";

/** Read the service account key from the environment. */
function loadCredentials() {
    const value = process.env.GSC_SERVICE_ACCOUNT_JSON;
    if (!value) {
        throw new Error("Missing GSC_SERVICE_ACCOUNT_JSON in the environment.");
    }

    // Accept either a path or an inline JSON blob.
    if (value.trimStart().startsWith("{")) return JSON.parse(value);

    try {
        return JSON.parse(readFileSync(value, "utf8"));
    } catch (error) {
        throw new Error(`Cannot read GSC_SERVICE_ACCOUNT_JSON (${value}): ${error.message}`);
    }
}

function base64url(value) {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** Fetch with exponential backoff on rate limits and transient failures. */
async function request(url, options, attempt = 0) {
    const response = await fetch(url, options);
    if (response.ok) return response.json();

    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
        const delay = 1000 * 2 ** attempt;
        await new Promise((resolve) => setTimeout(resolve, delay));
        return request(url, options, attempt + 1);
    }

    const text = await response.text();
    let detail = text;
    try {
        const parsed = JSON.parse(text);
        detail = parsed.error?.message ?? parsed.error_description ?? text;
    } catch {
        // keep the raw body
    }
    throw new Error(`${response.status} ${detail.slice(0, 400)}`);
}

let cachedToken = null;

/** Sign a JWT and exchange it for an access token. Cached for the process. */
export async function getAccessToken() {
    if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
        return cachedToken.value;
    }

    const credentials = loadCredentials();
    const now = Math.floor(Date.now() / 1000);
    const unsigned = `${base64url({ alg: "RS256", typ: "JWT" })}.${base64url({
        iss: credentials.client_email,
        scope: SCOPE,
        aud: credentials.token_uri,
        iat: now,
        exp: now + 3600,
    })}`;

    const signature = createSign("RSA-SHA256")
        .update(unsigned)
        .sign(credentials.private_key, "base64url");

    const payload = await request(credentials.token_uri, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
            grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
            assertion: `${unsigned}.${signature}`,
        }),
    });

    if (!payload.access_token) {
        throw new Error("No access token returned. Check the service account key.");
    }

    cachedToken = {
        value: payload.access_token,
        expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
    };
    return cachedToken.value;
}

/** Properties the service account can see. */
export async function listSites(token) {
    const payload = await request(`${API}/webmasters/v3/sites`, {
        headers: { authorization: `Bearer ${token}` },
    });
    return payload.siteEntry ?? [];
}

/**
 * Pick the property to query.
 *
 * Prefers an explicit GSC_SITE, then the only property on the account, then
 * the domain property, which is the one that sees every subdomain.
 */
export function chooseSite(sites, preferred = process.env.GSC_SITE) {
    if (sites.length === 0) {
        throw new Error("The service account has access to no Search Console properties.");
    }
    if (preferred) {
        const match = sites.find((site) => site.siteUrl === preferred);
        if (!match) {
            throw new Error(
                `GSC_SITE "${preferred}" not found. Available: ${sites
                    .map((site) => site.siteUrl)
                    .join(", ")}`,
            );
        }
        return match.siteUrl;
    }
    const domain = sites.find((site) => site.siteUrl.startsWith("sc-domain:"));
    return (domain ?? sites[0]).siteUrl;
}

/** One searchAnalytics page. Callers paginate with startRow. */
export async function querySite(token, site, body) {
    return request(
        `${API}/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`,
        {
            method: "POST",
            headers: {
                authorization: `Bearer ${token}`,
                "content-type": "application/json",
            },
            body: JSON.stringify(body),
        },
    );
}

/** Index status for a single URL. Quota is 2,000 calls per day per property. */
export async function inspectUrl(token, site, url) {
    return request(`${API}/v1/urlInspection/index:inspect`, {
        method: "POST",
        headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
        },
        body: JSON.stringify({ inspectionUrl: url, siteUrl: site }),
    });
}
