"""python3 -m unittest discover -s infra/self-hosted -p 'test_*.py'."""
import json
import re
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

    def test_only_types_the_cdn_shows_inline_open_from_a_signed_link(self):
        cdn = (HERE.parent / "packages/shared/src/file_host_response.ts").read_text()
        inline = set(re.findall(r"'(\w+/[\w.-]+)'", cdn.split("INLINE_TYPES = [")[1].split("]")[0]))
        routes = (HERE / "storage-routes.caddy").read_text()
        types = re.findall(r"header Content-Type (\S+)", routes)
        self.assertIn("image/png", types)
        for name in types:
            self.assertTrue(name in inline or re.fullmatch(r"(audio|video)/[\w.-]+", name), name)
        # Whatever is left, with or without a stored file name, is a sandboxed download.
        self.assertIn("@other_file status 2xx\n", routes)
        for matcher in ("@named_download", "@other_file"):
            block = routes.split(f"handle_response {matcher} {{")[1].split("copy_response")[0]
            self.assertIn('Content-Security-Policy "sandbox;', block)
        self.assertIn("Content-Disposition attachment\n", block)


if __name__ == "__main__":
    unittest.main()
