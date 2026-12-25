import { DefaultAzureCredential } from "@azure/identity";
const endpoint = "https://mock.services.ai.azure.com/api/projects/test";
Object.assign(process.env, {
  SITEWATCH_FOUNDRY_ENABLED: "true",
  AZURE_AI_PROJECT_ENDPOINT: endpoint,
  AZURE_AI_MODEL_DEPLOYMENT_NAME: "test-model",
});
DefaultAzureCredential.prototype.getToken = async (scope) => {
  if (scope !== "https://ai.azure.com/.default") throw Error();
  return { token: "mock" };
};
const original = globalThis.fetch;
globalThis.fetch = async (url, options) => {
  if (new URL(url).hostname === "127.0.0.1") return original(url, options);
  if (
    url !== endpoint + "/openai/v1/responses" ||
    options.method !== "POST" ||
    options.headers.authorization !== "Bearer mock" ||
    options.redirect !== "error"
  )
    throw Error();
  const body = JSON.parse(options.body);
  const input = JSON.parse(body.input);
  if (
    body.store !== false ||
    body.model !== "test-model" ||
    input.site !== "KP01"
  )
    throw Error();
  if (input.question.includes("throttle"))
    return new Response(null, { status: 429 });
  if (input.question.includes("malformed")) return new Response("bad");
  if (input.question.includes("peak") && input.wettest.crossings !== 14)
    throw Error();
  if (input.question === "wettest" && input.wettest !== null) throw Error();
  const plan = { interval: "wettest", focus: "traffic" };
  if (input.question.includes("forged")) plan.sources = ["invented"];
  return Response.json({
    status: "completed",
    output: [
      {
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(plan) }],
      },
    ],
  });
};
