#!/usr/bin/env bash
# Instala la app en el emulador, la abre y falla si se cierra sola.
set -eu
mkdir -p android/capturas
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb logcat -c
adb shell monkey -p com.silkkasports.app -c android.intent.category.LAUNCHER 1
sleep 3; adb exec-out screencap -p > android/capturas/1-arranque.png
sleep 25; adb exec-out screencap -p > android/capturas/2-abierta.png
adb shell dumpsys activity activities | grep -E "topResumedActivity|mResumedActivity" | tee android/capturas/actividad.txt
adb logcat -d > android/capturas/logcat.txt
if grep -E "FATAL EXCEPTION|ANR in com.silkkasports" android/capturas/logcat.txt; then echo "La app se cerró"; exit 1; fi
grep -E "silkkasports|chrome" android/capturas/actividad.txt
