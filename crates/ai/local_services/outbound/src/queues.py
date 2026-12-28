"""Give the message queues service back what it forgets on every start.

LocalStack keeps tables and forgets queues, buckets and keys. It runs this file
each time it is ready, and its health check waits for the result, so no other
service starts against an empty one.

The keys seal the sign-ins of connected accounts in the database. They are made
once, kept in LocalStack's own volume and never replaced: without this file the
sealed data cannot be opened by anyone.
"""

import base64
import json
import os
import pathlib
import uuid

import boto3
from botocore.exceptions import ClientError
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec

RESOURCES = pathlib.Path(os.environ.get("ROX_RESOURCES", "/etc/rox/resources.json"))
KEYS = pathlib.Path(os.environ.get("ROX_KEYS", "/var/lib/localstack/rox/keys.json"))
CORS = {
    "CORSRules": [
        {
            "AllowedOrigins": ["*"],
            "AllowedMethods": ["GET", "PUT", "POST", "DELETE", "HEAD"],
            "AllowedHeaders": ["*"],
            "ExposeHeaders": ["ETag"],
            "MaxAgeSeconds": 3600,
        }
    ]
}


def client(name):
    return boto3.client(
        name,
        endpoint_url="http://localhost:4566",
        region_name="us-east-1",
        # LocalStack accepts any pair; a real one never reaches it.
        aws_access_key_id="test",
        aws_secret_access_key="test",
    )


def material(use):
    """New secret bytes: 32 random ones to seal, a P-256 key to sign."""
    if use == "seal":
        secret = os.urandom(32)
    elif use == "sign":
        secret = ec.generate_private_key(ec.SECP256R1()).private_bytes(
            serialization.Encoding.DER,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        )
    else:
        raise ValueError(f"unknown use of a key: {use}")
    return base64.b64encode(secret).decode()


def save(path, data):
    """Replace the file whole, readable by its owner only."""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    pending = path.with_suffix(".pending")
    pending.unlink(missing_ok=True)
    descriptor = os.open(pending, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w") as file:
        json.dump(data, file, indent=1)
        file.flush()
        os.fsync(file.fileno())
    pending.replace(path)


def stored_keys(wanted, path):
    """The kept keys plus new ones for aliases that have none.

    A file that cannot be read stops the start: making new keys instead would
    lock the person out of what the old ones sealed.
    """
    keys = json.loads(path.read_text()) if path.exists() else {}
    missing = [key for key in wanted if key["alias"] not in keys]
    for key in missing:
        keys[key["alias"]] = {
            "id": str(uuid.uuid4()),
            "use": key["use"],
            "material": material(key["use"]),
        }
    if missing:
        # On the disk before anything can be sealed with them.
        save(path, keys)
    return keys


def restore_keys(kms, keys):
    pages = kms.get_paginator("list_aliases").paginate()
    present = {entry["AliasName"] for page in pages for entry in page["Aliases"]}
    for alias, key in keys.items():
        if alias in present:
            continue
        spec = {"KeySpec": "ECC_NIST_P256", "KeyUsage": "SIGN_VERIFY"} if key["use"] == "sign" else {}
        kms.create_key(
            Tags=[
                {"TagKey": "_custom_id_", "TagValue": key["id"]},
                {"TagKey": "_custom_key_material_", "TagValue": key["material"]},
            ],
            **spec,
        )
        kms.create_alias(AliasName=alias, TargetKeyId=key["id"])


def restore_queues(sqs, queues):
    addresses = {}
    for queue in queues:
        first = {"FifoQueue": "true"} if queue["name"].endswith(".fifo") else {}
        try:
            address = sqs.create_queue(QueueName=queue["name"], Attributes=first)["QueueUrl"]
        except ClientError as error:
            if error.response["Error"]["Code"] not in ("QueueAlreadyExists", "QueueNameExists"):
                raise
            address = sqs.get_queue_url(QueueName=queue["name"])["QueueUrl"]
        addresses[queue["name"]] = address
    # A queue for given up messages has to exist before another names it.
    for queue in queues:
        if queue.get("attributes"):
            sqs.set_queue_attributes(QueueUrl=addresses[queue["name"]], Attributes=queue["attributes"])


def restore_buckets(s3, buckets):
    present = {bucket["Name"] for bucket in s3.list_buckets()["Buckets"]}
    for name in buckets:
        if name not in present:
            s3.create_bucket(Bucket=name)
        s3.put_bucket_cors(Bucket=name, CORSConfiguration=CORS)


def main():
    resources = json.loads(RESOURCES.read_text())
    restore_keys(client("kms"), stored_keys(resources["keys"], KEYS))
    restore_queues(client("sqs"), resources["queues"])
    restore_buckets(client("s3"), resources["buckets"])


# LocalStack runs the file's text without giving it a name of its own.
if __name__ in ("__main__", "builtins"):
    main()
