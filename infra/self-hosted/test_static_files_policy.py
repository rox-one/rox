"""python3 -m unittest discover -s infra/self-hosted -p 'test_*.py'."""
import json
from pathlib import Path
import unittest

HERE = Path(__file__).parent


class StaticFilesPolicyTest(unittest.TestCase):
    def test_an_unsigned_reader_gets_one_file_by_id_and_nothing_else(self):
        (statement,) = json.loads((HERE / "static-files-policy.json").read_text())["Statement"]
        self.assertEqual((statement["Effect"], statement["Principal"]), ("Allow", "*"))
        self.assertEqual(statement["Action"], ["s3:GetObject"])
        self.assertEqual(statement["Resource"], ["arn:aws:s3:::static-file-storage/file/*"])

    def test_a_link_without_a_credential_never_reaches_the_storage(self):
        routes = (HERE / "storage-routes.caddy").read_text()
        self.assertIn("@s3_link query X-Amz-Credential=*\n", routes)


if __name__ == "__main__":
    unittest.main()
