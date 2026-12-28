"""Runs where the script runs, in the LocalStack image:

docker run --rm -v "$PWD/crates/ai/local_services/outbound/src:/t:ro" -w /t \
  --entrypoint /opt/code/localstack/.venv/bin/python localstack/localstack:4 -B -m unittest test_queues
"""

import base64
import json
import pathlib
import stat
import tempfile
import unittest

import queues

SEAL = {"alias": "alias/logins", "use": "seal"}
SIGN = {"alias": "alias/tokens", "use": "sign"}


class Keys(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = pathlib.Path(directory.name) / "rox" / "keys.json"

    def test_a_key_is_made_once_and_kept(self):
        first = queues.stored_keys([SEAL], self.path)
        both = queues.stored_keys([SEAL, SIGN], self.path)
        self.assertEqual(both["alias/logins"], first["alias/logins"])
        self.assertEqual(len(base64.b64decode(first["alias/logins"]["material"])), 32)
        self.assertEqual(json.loads(self.path.read_text()), both)
        # An alias a newer set no longer names may still have sealed data.
        self.assertEqual(queues.stored_keys([], self.path), both)

    def test_only_the_owner_reads_the_file(self):
        queues.stored_keys([SEAL], self.path)
        self.assertEqual(stat.S_IMODE(self.path.stat().st_mode), 0o600)
        self.assertEqual(stat.S_IMODE(self.path.parent.stat().st_mode), 0o700)

    def test_a_damaged_file_stops_the_start_and_stays(self):
        self.path.parent.mkdir()
        self.path.write_text('{"alias/logins": {"id"')
        with self.assertRaises(ValueError):
            queues.stored_keys([SEAL], self.path)
        self.assertEqual(self.path.read_text(), '{"alias/logins": {"id"')


if __name__ == "__main__":
    unittest.main()
