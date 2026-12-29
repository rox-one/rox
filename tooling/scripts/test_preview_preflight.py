"""Host-admission checks; no Docker or Nix is needed for these unit tests."""
import unittest
from pathlib import Path
from unittest.mock import patch, Mock

from preview_preflight import GIB, inspect


class PreflightTests(unittest.TestCase):
    def setUp(self):
        self.host = Mock(return_value="unix:///var/run/docker.sock")
        self.daemon = Mock(return_value="/var/lib/docker")

    def check(self, **overrides):
        args = dict(root=Path("/checkout"), environ={}, system="Linux",
                    which=lambda name: "/bin/" + name,
                    available=lambda path: 100 * GIB, memory=lambda: 16 * GIB,
                    docker_host=self.host, docker_ok=self.daemon)
        args.update(overrides)
        with patch.object(Path, "is_file", return_value=True), \
             patch.object(Path, "exists", autospec=True, side_effect=lambda path: str(path) in ("/checkout", "/nix/store")), \
             patch.object(Path, "is_dir", return_value=True):
            return inspect(**args)

    def test_pass_local(self):
        self.assertEqual(self.check(), [])
        self.daemon.assert_called_once()

    def test_mac_never_touches_docker(self):
        self.assertIn("requires Linux", self.check(system="Darwin")[0])
        self.host.assert_not_called()
        self.daemon.assert_not_called()

    def test_capacity_failure(self):
        errors = self.check(available=lambda _: 4 * GIB, memory=lambda: GIB)
        self.assertTrue(any("60 GiB" in e for e in errors))
        self.assertTrue(any("8 GiB" in e for e in errors))
        self.host.assert_not_called()

    def test_remote_endpoint_refused(self):
        self.assertIn("Unix socket", self.check(environ={"DOCKER_HOST": "ssh://example.invalid"})[0])
        self.daemon.assert_not_called()

    def test_context_override_is_checked(self):
        self.host.return_value = "ssh://example.invalid"
        self.assertIn("Unix socket", self.check(environ={
            "DOCKER_CONTEXT": "remote", "DOCKER_HOST": "unix:///var/run/docker.sock"
        })[0])
        self.daemon.assert_not_called()

    def test_docker_volume_capacity(self):
        self.assertIn("Docker storage", self.check(available=lambda path: GIB if str(path) == "/var/lib/docker" else 100 * GIB)[0])

    def test_credential_values_never_appear(self):
        errors = self.check(environ={"GOOGLE_GENERATIVE_AI_API_KEY": "do-not-print"})
        self.assertIn("GOOGLE_GENERATIVE_AI_API_KEY", errors[0])
        self.assertNotIn("do-not-print", errors[0])
        self.host.assert_not_called()

    def test_missing_docker(self):
        self.assertIn("docker is missing", self.check(which=lambda _: None)[1])
        self.host.assert_not_called()


if __name__ == "__main__":
    unittest.main()
