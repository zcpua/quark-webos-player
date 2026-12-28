#!/usr/bin/env python3
"""Renew your LG webOS Developer Mode session. Requires Python 3.9+."""

import argparse
import datetime
import http.client
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request

TOKEN = Path.home() / ".webos-player" / "devmode.token"
ENDPOINT = "https://developer.lge.com/secure/ResetDevModeSession.dev"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read_tv(device):
    cli = shutil.which("ares-novacom")
    if not cli or not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]*", device):
        raise ValueError("Check the webOS CLI installation and device name.")
    try:
        result = subprocess.run(
            [cli, "--device", device, "--run", "cat /var/luna/preferences/devmode_enabled"],
            capture_output=True, timeout=30, check=True, stdin=subprocess.DEVNULL,
        )
    except (OSError, subprocess.SubprocessError):
        raise ValueError("Check TV power, Developer Mode, pairing and device name.") from None
    # ares-novacom may print a target banner before the remote output.
    lines = [line.strip() for line in result.stdout.splitlines() if line.strip()]
    if not lines:
        raise ValueError("TV returned no token. Check Developer Mode.")
    return lines[-1].decode("ascii")


def renew(token):
    if not re.fullmatch(r"[A-Za-z0-9]+", token):
        raise ValueError("Invalid token format. Run setup again.")
    url = ENDPOINT + "?" + urllib.parse.urlencode({"sessionToken": token})
    try:
        with urllib.request.build_opener(NoRedirect()).open(url, timeout=20) as response:
            data = json.loads(response.read(65536))
            if response.status != 200 or not isinstance(data, dict) or data.get("result") != "success":
                raise ValueError
    except (OSError, ValueError, urllib.error.URLError, EOFError, http.client.HTTPException):
        # Never print the URL, response body or raw exception.
        raise ValueError("Renewal failed. Check network and session, then retry setup or use EXTEND.") from None


def save(token):
    TOKEN.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=TOKEN.parent, delete=False) as tmp:
        path = Path(tmp.name)
        try:
            tmp.write(token.encode("ascii"))
            tmp.close()
            os.replace(path, TOKEN)
        finally:
            path.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--setup", metavar="DEVICE", help="Read from a paired TV, renew and save")
    args = parser.parse_args()
    if args.setup:
        token = read_tv(args.setup)
        renew(token)
        save(token)
    else:
        if not TOKEN.is_file():
            raise ValueError("Missing token. Run --setup tv first.")
        renew(TOKEN.read_text(encoding="ascii").strip())


if __name__ == "__main__":
    timestamp = datetime.datetime.now().astimezone().isoformat(timespec="seconds")
    try:
        main()
    except ValueError as exc:
        message = "Invalid token encoding." if isinstance(exc, UnicodeError) else str(exc)
        sys.exit(f"{timestamp} ERROR: {message}")
    except OSError:
        sys.exit(f"{timestamp} ERROR: Check your home directory and file permissions.")
    print(timestamp, "OK")
