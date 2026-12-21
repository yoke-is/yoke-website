// Run: node --test test/*.test.mjs  — what sendMail writes to the Worker's (stored) logs.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { sendMail } from "../src/worker.js";

const realFetch = globalThis.fetch;
const realError = console.error;
afterEach(() => { globalThis.fetch = realFetch; console.error = realError; });

test("a refused send logs Resend's status and error name, never the body that quotes the address", async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ statusCode: 422, name: "validation_error", message: "Invalid `to` field: someone@example.com" }), { status: 422 });
  const lines = [];
  console.error = (...args) => lines.push(args.map(String).join(" "));
  const res = await sendMail({ RESEND_API_KEY: "k" }, { kind: "signup", to: "someone@example.com", subject: "s", text: "t" });
  assert.deepEqual(res, { status: 422 });
  assert.deepEqual(lines, ["resend send failed signup 422 validation_error"]);
});

test("a refusal that isn't Resend's JSON logs the status alone", async () => {
  globalThis.fetch = async () => new Response("<html>bad gateway for someone@example.com</html>", { status: 502 });
  const lines = [];
  console.error = (...args) => lines.push(args.map(String).join(" "));
  await sendMail({ RESEND_API_KEY: "k" }, { kind: "signup", to: "someone@example.com", subject: "s", text: "t" });
  assert.deepEqual(lines, ["resend send failed signup 502 unknown"]);
});

test("a refused batch throws with Resend's status and error name, never the body that quotes an address", async () => {
  const { sendBatch } = await import("../src/changelog-mail.js");
  globalThis.fetch = async () => new Response(JSON.stringify({ statusCode: 422, name: "validation_error", message: "Invalid `to` field: someone@example.com" }), { status: 422 });
  await assert.rejects(sendBatch({ RESEND_API_KEY: "k" }, [{ to: ["someone@example.com"] }], "key"), (err) => {
    assert.equal(err.message, "resend batch: HTTP 422 validation_error");
    return true;
  });
});

test("a refusal whose JSON body is null still logs the status", async () => {
  globalThis.fetch = async () => new Response("null", { status: 500 });
  const lines = [];
  console.error = (...args) => lines.push(args.map(String).join(" "));
  const res = await sendMail({ RESEND_API_KEY: "k" }, { kind: "signup", to: "someone@example.com", subject: "s", text: "t" });
  assert.deepEqual(res, { status: 500 });
  assert.deepEqual(lines, ["resend send failed signup 500 unknown"]);
});
