P=app.mirokogram; mkdir -p shots; S() { adb exec-out screencap -p > shots/$API-$1.png; }
adb root; sleep 4; adb wait-for-device; adb shell settings put global hide_error_dialogs 1; adb shell locksettings set-disabled true; adb logcat -c
echo "## install $(adb install -r Mirokogram-*.apk | tail -1)"; echo "## site $(curl -s https://mirokogram.miroko.fun/build.txt)"
echo "## $(adb shell am start -W -n $P/.MainActivity | grep TotalTime)"
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do sleep 10; F=$(adb shell ls /data/data/$P/files/web 2>/dev/null | tr '\n' ' '); echo "## $((i*10)) s: $F"; case "$F" in *next.json*) break;; esac; done; S before
adb shell head -c 90 /data/data/$P/files/web/next.json | sed 's/^/## next /'; echo; adb shell ls /data/data/$P/files/web/blobs | wc -l | sed 's/^/## blobs /'
adb shell am force-stop $P; adb shell am start -W -n $P/.MainActivity >/dev/null; sleep 20; S after
echo "## after $(adb shell ls /data/data/$P/files/web | tr '\n' ' ')"; adb shell head -c 90 /data/data/$P/files/web/current.json | sed 's/^/## current /'; echo
adb logcat -d > shots/$API-logcat.txt; grep -E " (Updates|WebFiles|Http|WebHost) *:|FATAL" shots/$API-logcat.txt | cut -c1-200 | tail -12 | sed 's/^/## /'
