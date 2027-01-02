#!/usr/bin/env python3
"""Turns the storage's own notices into the S3 "object created" messages services read.

AWS S3 tells SQS about every upload. SeaweedFS only calls a webhook, and R2
writes to a Cloudflare queue. Without this step an uploaded document is never
finalized. An upload that can't be passed on is not confirmed, so the storage or
the queue hands it over again. Standard library only.

Environment: BUCKET_QUEUES, `bucket=queue URL` pairs separated by spaces. For R2
also R2_QUEUE_URL (`https://api.cloudflare.com/client/v4/accounts/<account>/queues/<queue id>`)
and R2_QUEUE_TOKEN, a token that may only read and write queues; the webhook is
then off.
"""
import base64, http.client, json, os, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote_plus, urlencode
from urllib.request import Request, urlopen

# How often an empty Cloudflare queue is asked, and how long a taken message waits
# before it is handed out again. A full batch is asked for the next one at once.
R2_POLL_SECONDS = 2
R2_LEASE_SECONDS = 60
R2_BATCH = 20
R2_MAX_PAUSE_SECONDS = 60
R2_UPLOADS = ("PutObject", "CopyObject", "CompleteMultipartUpload")

# The local queue server only reads the region and account from this header.
QUEUE_AUTH = "AWS4-HMAC-SHA256 Credential=test/20260101/us-east-1/sqs/aws4_request, SignedHeaders=host, Signature=none"


def uploaded_object(event):
    """(bucket, key, size) of a finished upload, or None for any other change."""
    entry = (event.get("message") or {}).get("new_entry")
    root, _, path = event.get("key", "").partition("/buckets/")
    bucket, _, key = path.partition("/")
    if root or not key or not entry or entry.get("is_directory") or key.startswith(".uploads/"):
        return None
    return bucket, key, (entry.get("attributes") or {}).get("file_size", 0)


def r2_uploaded_object(body):
    """(bucket, key, size) of an upload a Cloudflare queue message reports, or None
    for any other change. Raises ValueError for a message it can't read."""
    try:
        # Documented as base64 for a pull; the dashboard's own list gives the plain text.
        event = json.loads(body if body.startswith("{") else base64.b64decode(body, validate=True))
        if event["action"] not in R2_UPLOADS:
            return None
        return event["bucket"], event["object"]["key"], event["object"].get("size", 0)
    except (KeyError, TypeError, AttributeError) as error:
        raise ValueError("not an R2 event") from error


def s3_message(bucket, key, size, now):
    who = {"principalId": "storage"}
    return json.dumps({"Records": [{
        "eventVersion": "2.1", "eventSource": "aws:s3", "awsRegion": "us-east-1",
        "eventTime": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(now)), "eventName": "ObjectCreated:Put",
        "userIdentity": who, "requestParameters": {"sourceIPAddress": "127.0.0.1"},
        "responseElements": {"x-amz-request-id": "", "x-amz-id-2": ""},
        "s3": {"s3SchemaVersion": "1.0", "configurationId": "storage-events",
               "bucket": {"name": bucket, "ownerIdentity": who, "arn": f"arn:aws:s3:::{bucket}"},
               "object": {"key": quote_plus(key, safe="/"), "size": size, "eTag": "", "sequencer": ""}}}]})


def send(queue_url, body):
    form = urlencode({"Action": "SendMessage", "Version": "2012-11-05", "MessageBody": body}).encode()
    with urlopen(Request(queue_url, data=form, headers={"Authorization": QUEUE_AUTH}), timeout=8):
        pass


def forward(queues, found):
    """Reports an upload to the bucket's queue; raises OSError when it can't."""
    if found[0] in queues:
        send(queues[found[0]], s3_message(*found, time.time()))
    else:
        print(f"no queue for bucket {found[0]}", flush=True)


def ask_r2(queue_url, token, action, body):
    request = Request(f"{queue_url}/messages/{action}", data=json.dumps(body).encode(),
                      headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    with urlopen(request, timeout=20) as answer:
        reply = json.load(answer)
    if not reply.get("success"):
        raise ValueError("the queue refused the request")
    return reply.get("result") or {}


def pass_on_r2(ask, report):
    """One round: passes on waiting uploads, confirms those, returns (taken, failed)."""
    messages = ask("pull", {"batch_size": R2_BATCH, "visibility_timeout_ms": R2_LEASE_SECONDS * 1000}).get("messages") or []
    done, failed = [], 0
    for message in messages:
        # What is left unconfirmed is handed over again when its lease runs out.
        try:
            found = r2_uploaded_object(message.get("body"))
            if found:
                report(found)
        except ValueError:
            # Not a failure to wait out: the uploads behind it must not be held up.
            print(f"unreadable queue message {message.get('id')}", flush=True)
            continue
        except OSError as error:
            print(f"queue unavailable: {error}", flush=True)
            failed += 1
            continue
        done.append({"lease_id": message["lease_id"]})
    if done:
        ask("ack", {"acks": done})
    return len(messages), failed


def watch_r2(queues, queue_url, token):
    print(f"storage events ready, {len(queues)} buckets, from a Cloudflare queue", flush=True)
    pause = R2_POLL_SECONDS
    while True:
        try:
            taken, failed = pass_on_r2(lambda action, body: ask_r2(queue_url, token, action, body),
                                       lambda found: forward(queues, found))
        except (OSError, ValueError, KeyError, http.client.HTTPException) as error:
            # The address holds no key, and the token is never part of an error.
            print(f"Cloudflare queue unavailable: {type(error).__name__} {getattr(error, 'code', '')}", flush=True)
            taken, failed = 0, 1
        if failed:
            pause = min(pause * 2, R2_MAX_PAUSE_SECONDS)
        else:
            pause = R2_POLL_SECONDS
            if taken == R2_BATCH:
                continue
        time.sleep(pause)


def main():
    queues = dict(pair.split("=", 1) for pair in os.environ["BUCKET_QUEUES"].split())
    if os.environ.get("R2_QUEUE_URL"):
        return watch_r2(queues, os.environ["R2_QUEUE_URL"].rstrip("/"), os.environ["R2_QUEUE_TOKEN"])

    class Events(BaseHTTPRequestHandler):
        def do_POST(self):
            status = 204
            try:
                found = uploaded_object(json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0)))))
                if found:
                    forward(queues, found)
            except OSError as error:
                print(f"queue unavailable: {error}", flush=True)
                status = 502
            except ValueError:
                status = 400
            self.send_response(status)
            self.send_header("Content-Length", "0")
            self.end_headers()

        def log_message(self, *_):
            """Object keys can hold an account name, so nothing is logged."""

    print(f"storage events ready, {len(queues)} buckets", flush=True)
    ThreadingHTTPServer(("", 8080), Events).serve_forever()


if __name__ == "__main__":
    main()
