#!/usr/bin/env bash
# Uploads every file of a directory to Cloud Storage from a Cloud Build step.
# The `artifacts` section of a build config lists the whole bucket first; this
# only creates objects, so the build's account needs access to one folder.
#
# usage: upload.sh <directory> <bucket> <folder>
set -euo pipefail

directory="$1" bucket="$2" folder="$3"

if ! command -v curl > /dev/null; then
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq
  apt-get install -y -qq --no-install-recommends ca-certificates curl > /dev/null
fi

# The token of the build's own account. Never print it.
token=$(curl -fsS --retry 5 -H 'Metadata-Flavor: Google' \
  http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token |
  sed -n 's/.*"access_token" *: *"\([^"]*\)".*/\1/p')
[ -n "$token" ] || { echo "The build machine gave no access token" >&2; exit 1; }

shopt -s nullglob
files=("$directory"/*)
[ "${#files[@]}" -gt 0 ] || { echo "$directory is empty" >&2; exit 1; }
for file in "${files[@]}"; do
  name=$(basename "$file")
  object=$(printf %s "$folder/$name" | sed 's|/|%2F|g')
  printf 'Authorization: Bearer %s\n' "$token" |
    curl -sS --fail-with-body --retry 5 -H @- -H 'Content-Type: application/octet-stream' \
      -T "$file" -X POST -o /tmp/upload.json \
      "https://storage.googleapis.com/upload/storage/v1/b/$bucket/o?uploadType=media&name=$object" ||
    { cat /tmp/upload.json >&2; exit 1; }
  echo "uploaded gs://$bucket/$folder/$name"
done
