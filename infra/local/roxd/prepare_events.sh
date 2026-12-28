#!/bin/sh
# Creates the event topics that do not exist yet. The list is a JSON array with
# one name a line. As many partitions as `cargo x kafka-provision` gives them.
set -eu
broker=kafka:29092
topics() { /opt/kafka/bin/kafka-topics.sh --bootstrap-server "$broker" "$@"; }

sed -n 's/^ *"\([^"]*\)",\{0,1\}$/\1/p' /app/topics.json | sort > /tmp/wanted
[ -s /tmp/wanted ] || { echo 'the list of topics is empty' >&2; exit 1; }
topics --list | sort > /tmp/present
missing=$(grep -vxF -f /tmp/present /tmp/wanted || true)
[ -n "$missing" ] || exit 0

# Every call starts a Java machine, so only a few run at a time.
echo "$missing" | xargs -P 4 -I '{}' /opt/kafka/bin/kafka-topics.sh \
    --bootstrap-server "$broker" --create --if-not-exists --topic '{}' \
    --partitions 6 --replication-factor 1
