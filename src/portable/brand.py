"""Stamp a renamed copy of the bundled Windows Electron executable before signing."""

import argparse
import ctypes
from ctypes import wintypes
from pathlib import Path
from struct import pack, unpack_from
import sys


NAME = "MonsterForge Studio"
FILENAME = "MonsterForge.exe"
VERSION = (2, 6, 0)
# The Windows x64 Electron distribution uses group 1 and version 1, both en-US.
LANG = 0x0409
RT_ICON, RT_GROUP_ICON, RT_VERSION = 3, 14, 16


def icon_resources(ico):
    reserved, kind, count = unpack_from("<HHH", ico)
    if reserved or kind != 1 or not count:
        raise ValueError("Invalid app.ico header")
    group = bytearray(ico[:6])
    for i in range(count):
        entry = 6 + 16 * i
        size, offset = unpack_from("<II", ico, entry + 8)
        if not size or offset < 6 + 16 * count or offset + size > len(ico):
            raise ValueError("Invalid app.ico frame")
        # A PE icon group references each image by resource ID instead of offset.
        group.extend(ico[entry:entry + 12] + pack("<H", i + 1))
        yield RT_ICON, i + 1, ico[offset:offset + size]
    yield RT_GROUP_ICON, 1, bytes(group)


def text(value):
    return (value + "\0").encode("utf-16le")


def block(key, value=b"", children=(), *, binary=False):
    """A VERSIONINFO node. Lengths are bytes except for UTF-16 value lengths."""
    length = len(value) if binary else len(value) // 2
    data = pack("<HHH", 0, length, int(not binary)) + text(key)
    for part in (value, *children):
        data += b"\0" * (-len(data) % 4) + part
    return pack("<H", len(data)) + data[2:]


def version_info():
    major, minor, patch = VERSION
    ms, ls = major << 16 | minor, patch << 16
    version = ".".join(map(str, VERSION))
    fixed = pack("<13I", 0xFEEF04BD, 0x10000, ms, ls, ms, ls,
                 0x3F, 0, 0x40004, 1, 0, 0, 0)
    fields = {
        "FileDescription": NAME, "FileVersion": version,
        "InternalName": Path(FILENAME).stem, "OriginalFilename": FILENAME,
        "ProductName": NAME, "ProductVersion": version,
    }
    strings = [block(key, text(value)) for key, value in fields.items()]
    table = block(f"{LANG:04X}04B0", children=strings)
    translation = block("Translation", pack("<HH", LANG, 1200), binary=True)
    return block("VS_VERSION_INFO", fixed, (
        block("StringFileInfo", children=[table]),
        block("VarFileInfo", children=[translation]),
    ), binary=True)


def stamp(exe):
    ico = Path(__file__).with_name("app.ico").read_bytes()
    resources = [*icon_resources(ico), (RT_VERSION, 1, version_info())]
    win = ctypes.WinDLL("kernel32", use_last_error=True)
    win.BeginUpdateResourceW.argtypes = [wintypes.LPCWSTR, wintypes.BOOL]
    win.BeginUpdateResourceW.restype = wintypes.HANDLE
    win.UpdateResourceW.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.LPVOID,
                                    wintypes.WORD, wintypes.LPVOID, wintypes.DWORD]
    win.UpdateResourceW.restype = wintypes.BOOL
    win.EndUpdateResourceW.argtypes = [wintypes.HANDLE, wintypes.BOOL]
    win.EndUpdateResourceW.restype = wintypes.BOOL
    handle = win.BeginUpdateResourceW(str(exe), False)
    if not handle:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        for kind, number, data in resources:
            if not win.UpdateResourceW(handle, kind, number, LANG, data, len(data)):
                raise ctypes.WinError(ctypes.get_last_error())
    except BaseException:
        win.EndUpdateResourceW(handle, True)  # discard pending changes
        raise
    if not win.EndUpdateResourceW(handle, False):
        raise ctypes.WinError(ctypes.get_last_error())


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exe", type=Path)
    target = parser.parse_args().exe.resolve()
    if sys.platform != "win32":
        parser.error("Windows is required")
    if target.name.lower() != FILENAME.lower() or not target.is_file():
        parser.error(f"Expected a staging copy named {FILENAME}")
    stamp(target)
