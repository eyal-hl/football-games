#!/usr/bin/env bash
# One-time (and safe to re-run): an uptime check on the API's /health every 5 minutes, and an email when it
# fails. Needs gcloud signed in to the project (scripts/setup_cloud.sh does that).
#
#   bash scripts/setup_uptime.sh you@example.com [host]
#
# host defaults to the Cloud Run service's own address. After the move to our own domain (ADR 0008), re-run
# with the domain so the check goes through the real front door.
#
# Cost: uptime checks are free up to 1M executions a month per project (this uses about 50k); the alert
# policy costs about $0.35 a month (Google's alerting price from Sep 2026).
set -euo pipefail

EMAIL=${1:?usage: setup_uptime.sh EMAIL [HOST]}
PROJECT=$(gcloud config get-value project 2>/dev/null)
REGION=${GCP_REGION:-europe-west1}
HOST=${2:-$(gcloud run services describe football-explorer --region "$REGION" --format 'value(status.url)' | sed 's#https://##')}
API=https://monitoring.googleapis.com/v3/projects/$PROJECT
NAME="API health"

call() { # METHOD PATH [JSON]
  curl -sf -X "$1" "$API/$2" -H "Authorization: Bearer $(gcloud auth print-access-token)" \
    -H "Content-Type: application/json" ${3:+-d "$3"}
}
lookup() { # PATH FIELD VALUE: the resource name of the first item whose FIELD is VALUE
  call GET "$1" | python -c "import json,sys; d=json.load(sys.stdin); k=[x for x in d if x!='nextPageToken' and x!='totalSize']; \
print(next((i['name'] for i in (d[k[0]] if k else []) if i.get('$2')=='$3'), ''))"
}

check=$(lookup uptimeCheckConfigs displayName "$NAME")
if [[ -z $check ]]; then
  check=$(call POST uptimeCheckConfigs "{
    \"displayName\": \"$NAME\",
    \"monitoredResource\": {\"type\": \"uptime_url\", \"labels\": {\"project_id\": \"$PROJECT\", \"host\": \"$HOST\"}},
    \"httpCheck\": {\"path\": \"/health\", \"port\": 443, \"useSsl\": true, \"validateSsl\": true},
    \"contentMatchers\": [{\"content\": \"\\\"status\\\":\\\"ok\\\"\", \"matcher\": \"CONTAINS_STRING\"}],
    \"period\": \"300s\", \"timeout\": \"10s\"}" | python -c "import json,sys; print(json.load(sys.stdin)['name'])")
  echo "Created uptime check on https://$HOST/health"
else
  echo "Uptime check exists: $check"
fi
check_id=${check##*/}

channel=$(lookup notificationChannels displayName "Email $EMAIL")
if [[ -z $channel ]]; then
  channel=$(call POST notificationChannels "{\"type\": \"email\", \"displayName\": \"Email $EMAIL\",
    \"labels\": {\"email_address\": \"$EMAIL\"}}" | python -c "import json,sys; print(json.load(sys.stdin)['name'])")
  echo "Created email channel for $EMAIL"
fi

if [[ -z $(lookup alertPolicies displayName "$NAME is failing") ]]; then
  call POST alertPolicies "{
    \"displayName\": \"$NAME is failing\",
    \"combiner\": \"OR\",
    \"conditions\": [{\"displayName\": \"/health fails from more than one region\", \"conditionThreshold\": {
      \"filter\": \"metric.type=\\\"monitoring.googleapis.com/uptime_check/check_passed\\\" AND metric.label.check_id=\\\"$check_id\\\" AND resource.type=\\\"uptime_url\\\"\",
      \"aggregations\": [{\"alignmentPeriod\": \"1200s\", \"perSeriesAligner\": \"ALIGN_NEXT_OLDER\",
        \"crossSeriesReducer\": \"REDUCE_COUNT_FALSE\", \"groupByFields\": [\"resource.label.*\"]}],
      \"comparison\": \"COMPARISON_GT\", \"thresholdValue\": 1, \"duration\": \"600s\",
      \"trigger\": {\"count\": 1}}}],
    \"notificationChannels\": [\"$channel\"],
    \"documentation\": {\"mimeType\": \"text/markdown\", \"content\": \"https://$HOST/health is failing. Check Cloud Run's logs and the last Deploy run.\"}}" >/dev/null
  echo "Created alert policy: email $EMAIL when /health fails for 10 minutes"
else
  echo "Alert policy exists"
fi
