#!/usr/bin/env bash
# Dedicated, new learning group only. No Azure calls in preview.
set -euo pipefail
: "${SUB:?}" "${GROUP:?}" "${REGION:?}" "${ACR:?}" "${AKS:?}" "${VM_SIZE:?}" "${ADMIN_IP:?}"
[[ $SUB =~ ^[a-fA-F0-9-]{36}$ && $GROUP =~ ^sitewatch-[a-z0-9-]+$ ]]
[[ $REGION =~ ^[a-z0-9]+$ && $ACR =~ ^[a-z0-9]{5,50}$ && $AKS =~ ^[a-z][a-z0-9-]+$ ]]
[[ $ADMIN_IP =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}/32$ && $VM_SIZE =~ ^Standard_[A-Za-z0-9_]+$ ]]
mode=${1:-preview}
case "$mode" in
  preview) ;;
  create)
    [[ ${APPROVED_SCOPE:-} == "$SUB/$GROUP/$REGION/$ACR/$AKS/$VM_SIZE/$ADMIN_IP" ]] || exit 2
    [[ $(az group exists --subscription "$SUB" -n "$GROUP" -o tsv | tr A-Z a-z) == false ]] || exit 3
    [[ $(az acr check-name --subscription "$SUB" -n "$ACR" --query nameAvailable -o tsv | tr A-Z a-z) == true ]] || exit 4
    ;;
  *) exit 2 ;;
esac
azure() {
  if [[ $mode == preview ]]; then
    printf '%q ' az "$@" --subscription "$SUB" --output none
    printf '\n'
  else
    az "$@" --subscription "$SUB" --output none
  fi
}
azure group create --name "$GROUP" --location "$REGION" --tags project=sitewatch purpose=learning
azure acr create -g "$GROUP" -n "$ACR" --sku Basic --role-assignment-mode rbac --admin-enabled false
azure aks create -g "$GROUP" -n "$AKS" --location "$REGION" --tier free --node-count 1 \
  --node-vm-size "$VM_SIZE" --enable-managed-identity --attach-acr "$ACR" --no-ssh-key \
  --network-plugin azure --network-plugin-mode overlay --network-dataplane cilium \
  --api-server-authorized-ip-ranges "$ADMIN_IP" --enable-oidc-issuer --enable-workload-identity
