#!/usr/bin/env bash
set -euo pipefail
export SUB=00000000-0000-0000-0000-000000000000 GROUP=sitewatch-example REGION=example
export AKS=example ACR=exampleonly VM_SIZE=Standard_Example ADMIN_IP=192.0.2.1/32
preview=$(bash infrastructure/azure.sh)
[[ $(grep -c '^az ' <<< "$preview") == 3 ]]
grep -q -- '--attach-acr exampleonly' <<< "$preview"
grep -q -- '--role-assignment-mode rbac' <<< "$preview"
if ADMIN_IP=0.0.0.0/0 bash infrastructure/azure.sh; then exit 1; fi
if APPROVED_SCOPE=wrong bash infrastructure/azure.sh create; then exit 1; fi
echo 'PASS Azure preview, broad network and wrong scope refused'
