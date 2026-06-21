#!/usr/bin/env python3
"""Local media-key helper for the Hand Gesture Trainer.

The browser app can't control other macOS apps, so it calls this helper over
localhost when a gesture fires. The helper simulates the matching *system media
key*, controlling whatever app currently owns media (Spotify, Apple Music,
browser video, etc.).

Run:
    python3 helper.py            # listens on http://localhost:5005

Requirements (macOS):
    pip3 install pyobjc          # for posting media-key events
    Grant Accessibility permission to your terminal:
        System Settings -> Privacy & Security -> Accessibility
"""

import sys
import json
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

PORT = 5005
VOL_STEP = 6  # volume up/down increment (0-100 scale)
# Which player to control first when more than one is running. Process names:
# "Music" = Apple Music, "Spotify" = Spotify.
PLAYER_PRIORITY = ["Music", "Spotify"]

# NX_KEYTYPE_* media key codes.
KEYS = {
    "playpause": 16,
    "next": 17,
    "previous": 18,
    "volup": 0,
    "voldown": 1,
}

# pyobjc is only needed to actually post the key events.
try:
    import Quartz
    from AppKit import NSEvent
    HAVE_MEDIA = True
except Exception:
    HAVE_MEDIA = False


def post_media_key(key_code):
    """Post a system-defined media-key NSEvent (key down then up).
    Fallback path; needs Accessibility permission and can be flaky."""
    def send(down):
        flags = 0xA00 if down else 0xB00
        data1 = (key_code << 16) | ((0xA if down else 0xB) << 8)
        ev = NSEvent.otherEventWithType_location_modifierFlags_timestamp_windowNumber_context_subtype_data1_data2_(
            14,          # NSSystemDefined
            (0, 0), flags, 0, 0, None, 8, data1, -1,
        )
        Quartz.CGEventPost(0, ev.CGEvent())  # 0 = kCGHIDEventTap
    send(True)
    send(False)


def osa(script):
    """Run an AppleScript snippet; return (ok, output/err)."""
    r = subprocess.run(["osascript", "-e", script], capture_output=True, text=True)
    return r.returncode == 0, (r.stdout or r.stderr).strip()


def app_running(proc_name):
    """True if a process with this exact name is running (no permission needed)."""
    return subprocess.run(["pgrep", "-x", proc_name],
                          capture_output=True).returncode == 0


# AppleScript transport commands for the player apps.
TRANSPORT = {"playpause": "playpause", "next": "next track", "previous": "previous track"}


def do_action(name):
    """Pick the most reliable method for each action.
    Volume -> system volume (no permission). Transport -> control the running
    player app via AppleScript (auto Automation prompt). Media key as fallback."""
    if name in ("volup", "voldown"):
        step = VOL_STEP if name == "volup" else -VOL_STEP
        ok, out = osa(
            "set v to output volume of (get volume settings)\n"
            "set v to v + (%d)\n"
            "if v > 100 then set v to 100\n"
            "if v < 0 then set v to 0\n"
            "set volume output volume v" % step)
        return (ok, "system-volume" if ok else out)

    if name in TRANSPORT:
        cmd = TRANSPORT[name]
        for app in PLAYER_PRIORITY:
            if app_running(app):
                ok, out = osa('tell application "%s" to %s' % (app, cmd))
                if ok:
                    return True, app.lower()
                return False, "%s: %s" % (app, out)
        # No known player running -> try the system media key (e.g. browser video).
        if HAVE_MEDIA:
            try:
                post_media_key(KEYS[name])
                return True, "media-key"
            except Exception as e:
                return False, "media-key failed: %s" % e
        return False, "no player app running (open Spotify/Music) and pyobjc unavailable"

    return False, "unknown action: %r" % name


class Handler(BaseHTTPRequestHandler):
    def _reply(self, code, obj):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        u = urlparse(self.path)
        if u.path == "/health":
            self._reply(200, {"ok": True, "media": HAVE_MEDIA})
            return
        if u.path == "/action":
            name = parse_qs(u.query).get("name", [""])[0]
            ok, msg = self._fire(name)
            self._reply(200 if ok else 400, {"ok": ok, "action": name, "msg": msg})
            return
        self._reply(404, {"ok": False, "msg": "not found"})

    def _fire(self, name):
        ok, info = do_action(name)
        print(("  -> %s via %s" if ok else "  !! %s failed: %s") % (name, info), flush=True)
        return ok, info

    def log_message(self, fmt, *args):
        # Compact request log so you can see the browser connecting.
        try:
            print("  [req] %s" % (args[0],), flush=True)
        except Exception:
            pass


def main():
    print("=" * 56)
    print(" Hand Gesture Trainer - media helper")
    print("=" * 56)
    if sys.platform != "darwin":
        print("! This helper targets macOS; other OSes unsupported.")
    print("Primary control:")
    print("  - Play/Pause/Next/Prev -> Spotify or Music via AppleScript")
    print("    (first use shows a one-click 'Allow' Automation prompt)")
    print("  - Volume -> system volume (no permission needed)")
    print("  - Fallback for transport when no player app is open -> media key%s"
          % ("" if HAVE_MEDIA else " (DISABLED: pyobjc not installed)"))
    print("Listening on http://localhost:%d   (Ctrl+C to stop)" % PORT)
    try:
        ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
