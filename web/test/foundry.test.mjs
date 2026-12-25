import test from "node:test";
import assert from "node:assert/strict";
import { interpret } from "../src/lib/server/foundry.js";
const env = {
  SITEWATCH_FOUNDRY_ENABLED: "true",
  AZURE_AI_PROJECT_ENDPOINT: "https://mock.services.ai.azure.com/api/projects/test",
  AZURE_AI_MODEL_DEPLOYMENT_NAME: "test-model",
};
test("disabled, missing or unsafe settings never acquire a token", async () => {
  let calls = 0;
  for (const override of [
    { SITEWATCH_FOUNDRY_ENABLED: "1" },
    { AZURE_AI_MODEL_DEPLOYMENT_NAME: "" },
    { AZURE_AI_PROJECT_ENDPOINT: env.AZURE_AI_PROJECT_ENDPOINT + "?foo" },
    { AZURE_AI_PROJECT_ENDPOINT: "https://other.example/api/projects/test" },
  ]) {
    assert.equal(await interpret({...env,...override}, {}, () => { calls++; }), null);
  }
  assert.equal(calls,0);
});
test("credential failure or timeout falls back without sending", async () => {
  let calls = 0;
  for (const token of [
    async () => { throw Error("mock auth error"); },
    () => new Promise(resolve => setTimeout(resolve, 50, {token:"mock"})),
  ]) {
    assert.equal(await interpret(env, {}, token, () => { calls++; }, 5), null);
  }
  await new Promise(resolve => setTimeout(resolve,60));
  assert.equal(calls,0);
});
