"""python3 -m unittest discover -s infra/self-hosted -p 'test_*.py'."""
import base64
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).parent))
from storage_events import pass_on_r2, r2_uploaded_object, s3_message, uploaded_object  # noqa: E402


def event(key, **entry):
    return {"event_type": "create", "key": key, "message": {"new_entry": {"attributes": {"file_size": 2}, **entry}}}


def r2_body(action="PutObject", **event):
    event = {"account": "a", "action": action, "bucket": "docs", "eventTime": "2027-01-02T00:00:00.000Z",
             "object": {"key": "user|a@b/id 1/6", "size": 2, "eTag": "e"}, **event}
    return base64.b64encode(json.dumps(event).encode()).decode()


class R2EventsTest(unittest.TestCase):
    def round(self, bodies, report=lambda found: None):
        calls = []

        def ask(action, body):
            calls.append((action, body))
            return {"messages": [{"lease_id": str(i), "body": body} for i, body in enumerate(bodies)]} if action == "pull" else {}

        return pass_on_r2(ask, report), calls[1:]

    def test_every_way_to_store_a_file_is_reported(self):
        for action in ("PutObject", "CopyObject", "CompleteMultipartUpload"):
            self.assertEqual(r2_uploaded_object(r2_body(action)), ("docs", "user|a@b/id 1/6", 2))

    def test_a_message_given_as_plain_text_is_read_too(self):
        plain = base64.b64decode(r2_body()).decode()
        self.assertEqual(r2_uploaded_object(plain), ("docs", "user|a@b/id 1/6", 2))

    def test_other_changes_are_ignored(self):
        self.assertIsNone(r2_uploaded_object(r2_body("DeleteObject")))

    def test_an_unreadable_message_is_kept_and_holds_nothing_up(self):
        broken = [r2_body(object={}), base64.b64encode(b"[]").decode(), "{", "?", None]
        for body in broken:
            with self.assertRaises(ValueError, msg=body):
                r2_uploaded_object(body)
        reported = []
        counts, calls = self.round([*broken, r2_body()], reported.append)
        self.assertEqual((counts, len(reported)), ((6, 0), 1))
        self.assertEqual(calls, [("ack", {"acks": [{"lease_id": "5"}]})])

    def test_passed_on_and_useless_messages_are_confirmed(self):
        reported = []
        counts, calls = self.round([r2_body(), r2_body("DeleteObject")], reported.append)
        self.assertEqual((counts, reported), ((2, 0), [("docs", "user|a@b/id 1/6", 2)]))
        self.assertEqual(calls, [("ack", {"acks": [{"lease_id": "0"}, {"lease_id": "1"}]})])

    def test_an_upload_that_was_not_passed_on_is_not_confirmed(self):
        def report(found):
            if found[0] == "down":
                raise OSError("refused")

        counts, calls = self.round([r2_body(), r2_body(bucket="down"), r2_body()], report)
        self.assertEqual(counts, (3, 1))
        self.assertEqual(calls, [("ack", {"acks": [{"lease_id": "0"}, {"lease_id": "2"}]})])

    def test_an_empty_queue_is_not_answered(self):
        self.assertEqual(self.round([]), ((0, 0), []))


class EventsTest(unittest.TestCase):
    def test_a_finished_upload_is_reported(self):
        self.assertEqual(uploaded_object(event("/buckets/docs/user|a@b/id 1/6")), ("docs", "user|a@b/id 1/6", 2))

    def test_other_changes_are_ignored(self):
        for other in (event("/buckets/docs"), event("/buckets/docs/dir", is_directory=True),
                      event("/buckets/docs/.uploads/x/0001.part"), event("/etc/buckets/docs/x"),
                      {"key": "/buckets/docs/x", "message": {}}, {}):
            self.assertIsNone(uploaded_object(other), other)

    def test_the_key_is_encoded_as_s3_does(self):
        record = json.loads(s3_message("docs", "user|a@b/id 1/6", 2, 0))["Records"][0]
        self.assertEqual(record["s3"]["object"]["key"], "user%7Ca%40b/id+1/6")
        self.assertEqual((record["eventName"], record["eventTime"]), ("ObjectCreated:Put", "1970-01-01T00:00:00.000Z"))


if __name__ == "__main__":
    unittest.main()
