"""Offline tests. Run with python3 -B -m unittest discover -s test."""

from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from tools import renew


class RenewalTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.token = Path(tmp.name) / "private" / "devmode.token"
        self.mock("tools.renew.TOKEN", self.token)
        self.mock("shutil.which", return_value="ares-novacom")
        self.cli = self.mock("subprocess.run")
        self.cli.return_value.stdout = b"[Info] Set target device : tv\r\nExampleOnly123\r\n"
        self.request = self.mock("urllib.request.build_opener").return_value.open
        self.response = self.request.return_value.__enter__.return_value
        self.response.status = 200
        self.response.read.return_value = b'{"result":"success"}'

    def mock(self, *args, **kwargs):
        p = patch(*args, **kwargs)
        self.addCleanup(p.stop)
        return p.start()

    def invoke(self, *args):
        with patch("sys.argv", ["renew.py", *args]):
            renew.main()

    def test_setup_and_scheduled_run(self):
        self.invoke("--setup", "tv")
        self.assertEqual(self.token.read_text(), "ExampleOnly123")
        if renew.os.name != "nt":
            self.assertEqual(self.token.stat().st_mode & 0o777, 0o600)
        self.invoke()
        self.cli.assert_called_once()
        self.assertEqual(self.request.call_count, 2)
        self.request.assert_called_with(renew.ENDPOINT + "?sessionToken=ExampleOnly123", timeout=20)

    def test_bad_response_preserves_saved_token(self):
        renew.save("Previous123")
        for body in [b'{"result":"failure"}', b'not JSON', b'[]']:
            self.response.read.return_value = body
            with self.assertRaisesRegex(ValueError, "Renewal failed"):
                self.invoke("--setup", "tv")
            self.assertEqual(self.token.read_text(), "Previous123")

    def test_missing_or_invalid_token_never_sent(self):
        with self.assertRaisesRegex(ValueError, "Missing"):
            self.invoke()
        for output in [b"", b"[Info] Set target device : tv\n", b"bad&token"]:
            self.cli.return_value.stdout = output
            with self.assertRaises(ValueError):
                self.invoke("--setup", "tv")
        self.request.assert_not_called()

    def test_network_error_does_not_expose_token(self):
        self.request.side_effect = OSError("sessionToken=ExampleOnly123")
        with self.assertRaises(ValueError) as failure:
            self.invoke("--setup", "tv")
        self.assertNotIn("ExampleOnly123", str(failure.exception))
        self.assertFalse(self.token.exists())
