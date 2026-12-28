import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  buildSteamLoginUrl,
  createLoginState,
  verifySteamAssertion,
} from "../steam/steamProvider.ts";

const ATTACKER = "76561190000000001";
const VICTIM = "76561190000000002";
const idUrl = (id: string) => `https://steamcommunity.com/openid/id/${id}`;

const state = createLoginState();
const realFetch = globalThis.fetch;
let sentToSteam: URLSearchParams[] = [];

// Faux Steam : n'authentifie que l'assertion signée pour ATTACKER.
beforeEach(() => {
  sentToSteam = [];
  globalThis.fetch = async (_url, init) => {
    const body = new URLSearchParams(String(init?.body));
    sentToSteam.push(body);
    const valid = body.get("openid.claimed_id") === idUrl(ATTACKER);
    return new Response(`ns:x\nis_valid:${valid}\n`);
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

function assertion(overrides: Record<string, string> = {}): URLSearchParams {
  return new URLSearchParams({
    state,
    "openid.ns": "http://specs.openid.net/auth/2.0",
    "openid.mode": "id_res",
    "openid.op_endpoint": "https://steamcommunity.com/openid/login",
    "openid.claimed_id": idUrl(ATTACKER),
    "openid.identity": idUrl(ATTACKER),
    "openid.return_to": `http://localhost:3000/api/auth/callback?state=${state}`,
    "openid.response_nonce": "2026-01-01T00:00:00Zabc",
    "openid.assoc_handle": "1234",
    "openid.signed":
      "signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle",
    "openid.sig": "sig",
    ...overrides,
  });
}

test("assertion valide → SteamID, vérifiée en check_authentication", async () => {
  assert.equal(await verifySteamAssertion(assertion(), state), ATTACKER);
  assert.equal(sentToSteam[0].get("openid.mode"), "check_authentication");
});

test("usurpation par claimed_id dupliqué → refusée sans appeler Steam", async () => {
  const params = new URLSearchParams([
    ["openid.claimed_id", idUrl(VICTIM)],
    ...assertion(),
  ]);
  assert.equal(params.get("openid.claimed_id"), idUrl(VICTIM));
  assert.equal(await verifySteamAssertion(params, state), null);
  assert.equal(sentToSteam.length, 0);
});

test("state absent, différent ou malformé → refusé", async () => {
  assert.equal(await verifySteamAssertion(assertion(), undefined), null);
  assert.equal(await verifySteamAssertion(assertion(), createLoginState()), null);
  assert.equal(await verifySteamAssertion(assertion(), ""), null);
  assert.equal(sentToSteam.length, 0);
});

test("return_to d'un autre site ou simple préfixe → refusé", async () => {
  for (const returnTo of [
    `https://evil.example/api/auth/callback?state=${state}`,
    `http://localhost:3000/api/auth/callback-evil?state=${state}`,
    "http://localhost:3000/api/auth/callback",
  ]) {
    assert.equal(
      await verifySteamAssertion(
        assertion({ "openid.return_to": returnTo }),
        state
      ),
      null
    );
  }
});

test("champ critique non signé ou identity divergente → refusé", async () => {
  const cases: Record<string, string>[] = [
    { "openid.signed": "signed,op_endpoint,identity,return_to,response_nonce" },
    { "openid.identity": idUrl(VICTIM) },
    { "openid.claimed_id": `${idUrl(ATTACKER)}/x` },
  ];
  for (const overrides of cases) {
    assert.equal(
      await verifySteamAssertion(assertion(overrides), state),
      null
    );
  }
});

test("Steam répond is_valid:false → refusé", async () => {
  const forged = assertion({
    "openid.claimed_id": idUrl(VICTIM),
    "openid.identity": idUrl(VICTIM),
  });
  assert.equal(await verifySteamAssertion(forged, state), null);
  assert.equal(sentToSteam.length, 1);
});

test("l'URL de login transporte le state dans return_to", () => {
  const url = new URL(buildSteamLoginUrl(state));
  const returnTo = new URL(url.searchParams.get("openid.return_to")!);
  assert.equal(returnTo.searchParams.get("state"), state);
});
