# Sitewatch assistant with Microsoft Foundry

The default is local. The web server calls the private read-only rainfall and traffic MCP tools for KP01. For an opted-in POST, a deployed model interprets the question and selects the interval and focus from the simulated evidence. Sitewatch calculates figures, handles gaps and supplies citations directly from MCP. The model cannot change tool arguments, author arbitrary claims or invent source IDs. This uses project Responses inference without provisioning a hosted agent or exposing MCP to Azure.

## Web runtime only

| Variable | Value |
|---|---|
| SITEWATCH_FOUNDRY_ENABLED | Exactly true to opt in. Unset or false for local. |
| AZURE_AI_PROJECT_ENDPOINT | https://RESOURCE.services.ai.azure.com/api/projects/PROJECT from project overview, without an API suffix |
| AZURE_AI_MODEL_DEPLOYMENT_NAME | Existing deployment name in that project, supporting Responses v1, instructions, store false and JSON text output |

Use the [Microsoft project quickstart](https://learn.microsoft.com/en-us/azure/foundry/quickstarts/get-started-code) and [Responses reference](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/responses). The server appends /openai/v1/responses and requests an Entra token with scope https://ai.azure.com/.default via DefaultAzureCredential. Use [Foundry User (formerly Azure AI User)](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/model-router-apis) scoped to the project for the calling identity. Use an existing authorised Azure CLI session for local smoke checks or a dedicated workload identity in AKS with injected AZURE_CLIENT_ID, AZURE_TENANT_ID and AZURE_FEDERATED_TOKEN_FILE. No keys or client secrets. Do not set PUBLIC_ variables. Configure the web origin correctly behind a trusted proxy.

Keep the demo private. Require authenticated, rate-limited access before enabling shared inference. The web route has no user login or spending controls. Each valid online chat POST can incur one inference charge. It sends the question (200 characters maximum), site, date, gate, direction and selected and wettest hourly summaries. Keep personal data out. Record IDs stay local. Store is false. A 12 second inference deadline, identity errors, invalid configuration, throttling or invalid output lead to labelled local answers. Offline simulation skips inference. Actual browser disconnection keeps saved dashboard data and disables chat. GET including legacy ask always stays local.

## Checks from project root

Follow LOCAL.md for install and build. The following checks use no Azure account or paid calls.

~~~powershell
node --test web/test/foundry.test.mjs
node services/local.mjs --test
node services/local.mjs --test --mock-foundry
~~~

## Live smoke only after approval for data and cost

Set the three web variables above in a private test session with an authorised identity. Start node services/local.mjs from the root. In another PowerShell window run these two billable requests using the default port.

~~~powershell
$body = @{ask='How busy were the gates in the wettest hour?'} | ConvertTo-Json
foreach ($query in 'hour=8','hour=10&scenario=gap') {
  $reply = Invoke-RestMethod -Uri "http://127.0.0.1:5310/api?$query" -Method Post -ContentType 'application/json' -Body $body
  $reply | ConvertTo-Json -Depth 4
  if ($reply.mode -ne 'foundry') { throw 'Local fallback is not a live pass' }
}
~~~

Expect 10:00 to 11:00 NZDT on 12 March 2026, 6 mm, 14 crossings (6 in and 8 out), R10 and 14 event references. With the gap, expect unknown wettest hour, unavailable rain and the same selected-hour traffic totals and event references. If local fallback appears, check project path, deployment, role, identity, quota and network before another paid attempt. Stop the launcher, unset SITEWATCH_FOUNDRY_ENABLED and restart for local operation.
