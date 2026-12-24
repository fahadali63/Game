#!/usr/bin/env bash
# Installs the APK on a running emulator and plays a few taps, so a release
# never ships an app that does not open. Usage: smoke-android.sh app.apk outdir
set -euo pipefail
APK=$1; OUT=$2; APP=com.stillwater.calm
mkdir -p "$OUT"

screen() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb shell cat /sdcard/ui.xml || true; }
fail() { adb exec-out screencap -p > "$OUT/failed.png" || true; echo "::error::$1 $(adb logcat -d -s Capacitor/Console:E AndroidRuntime:E chromium:E | tail -5 | tr '\n' ' ')"; exit 1; }
wait_for() { for _ in $(seq 40); do screen > ui.xml; grep -qF "$1" ui.xml && return 0; sleep 2; done; fail "Never saw: $1."; }
tap() {
  wait_for "$1"
  local at; at=$(python3 - "$1" <<'PY'
import re, sys, xml.etree.ElementTree as T
hits = [n for n in T.parse('ui.xml').iter('node') if sys.argv[1] in (n.get('text', '') + '|' + n.get('content-desc', ''))]
hits.sort(key=lambda n: n.get('clickable') != 'true')
a, b, c, d = map(int, re.findall(r'\d+', hits[0].get('bounds')))
print((a + c) // 2, (b + d) // 2)
PY
)
  adb shell input tap $at; sleep 2
}
shot() { adb exec-out screencap -p > "$OUT/$1.png"; }

adb install -r "$APK"
adb shell am start -W -n "$APP/.MainActivity"
wait_for 'A quiet place to unwind'; shot 1-intro
tap 'Skip'; wait_for 'Tide Pools'; shot 2-home
tap 'Tide Pools'; tap 'Play level 1'; wait_for 'How to play'; shot 3-tide
adb shell input keyevent BACK; sleep 1   # closes the how-to
adb shell input keyevent BACK; sleep 1   # back to the levels
wait_for 'Play level 1'
adb shell input keyevent BACK; wait_for 'Merge Meadow'; shot 4-back
adb shell am force-stop "$APP"; adb shell am start -W -n "$APP/.MainActivity"
wait_for 'Tide Pools'                    # the intro is not shown twice: saving works
adb shell pidof "$APP" >/dev/null || fail 'The app closed itself.'
echo "::notice::Smoke test passed"
