import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  getAppBaseUrl,
  isAllowedHost,
  isAllowedOrigin,
  isLoopbackApp,
} from "../appUrl.ts";

afterEach(() => {
  delete process.env.APP_BASE_URL;
  delete process.env.PORT;
});

test("en local, les alias de localhost sont acceptés sur le même port", () => {
  for (const host of ["localhost:3000", "127.0.0.1:3000", "[::1]:3000"]) {
    assert.equal(isAllowedHost(host), true, host);
  }
  assert.equal(isAllowedHost("localhost:4000"), false);
  assert.equal(isAllowedOrigin("https://localhost:3000"), false);
});

test("hôtes étrangers ou malformés refusés (DNS rebinding)", () => {
  for (const host of [
    null,
    "",
    "evil.example",
    "evil.example:3000",
    "localhost:3000.evil.example",
    "evil@localhost:3000",
    "localhost:3000/x",
  ]) {
    assert.equal(isAllowedHost(host), false, String(host));
  }
  assert.equal(isAllowedOrigin("null"), false);
  assert.equal(isAllowedOrigin(null), false);
});

test("APP_BASE_URL : seule cette origine passe, localhost compris", () => {
  process.env.APP_BASE_URL = "https://jeux.example/";
  assert.equal(getAppBaseUrl(), "https://jeux.example");
  assert.equal(isLoopbackApp(), false);
  assert.equal(isAllowedHost("jeux.example"), true);
  assert.equal(isAllowedHost("localhost:3000"), false);
  assert.equal(isAllowedOrigin("http://jeux.example"), false);
});

test("sans APP_BASE_URL, le port suit process.env.PORT", () => {
  process.env.PORT = "3005";
  assert.equal(getAppBaseUrl(), "http://localhost:3005");
});
