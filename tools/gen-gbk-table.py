#!/usr/bin/env python3
"""Regenerate the GBK decode table used by the TV service."""
import struct
from pathlib import Path

entries = []
for b1 in range(0x81, 0xFF):
    for b2 in list(range(0x40, 0x7F)) + list(range(0x80, 0xFF)):
        try:
            cp = ord(bytes([b1, b2]).decode("gbk"))
        except UnicodeDecodeError:
            cp = 0xFFFD
        entries.append(cp)

dest = Path(__file__).resolve().parents[1] / "service/com.quarktv.player.service/lib/gbk-table.bin"
dest.write_bytes(b"".join(struct.pack("<H", cp) for cp in entries))
print(f"wrote {dest} ({dest.stat().st_size} bytes, {len(entries)} slots)")
