#!/usr/bin/env bash
# Instala la app en el emulador, la abre y falla si se cierra o no llega a mostrarse.
# Los avisos salen como anotaciones de GitHub para leer el motivo sin bajar archivos.
set -u
app=com.silkkasports.app
out=android/capturas
mkdir -p "$out"
fail() { echo "::error title=Emulador::$1"; exit 1; }

adb install -r android/app/build/outputs/apk/debug/app-debug.apk || fail "No se pudo instalar"
adb logcat -c
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$app/com.google.androidbrowserhelper.trusted.LauncherActivity" | tee "$out/inicio.txt"
sleep 3; adb exec-out screencap -p > "$out/1-arranque.png"
sleep 25; adb exec-out screencap -p > "$out/2-abierta.png"
adb shell dumpsys activity activities > "$out/actividades.txt"
adb logcat -d > "$out/logcat.txt"

top=$(grep -m1 -iE "topResumedActivity|mResumedActivity|ResumedActivity:" "$out/actividades.txt" | xargs)
chrome=$(adb shell dumpsys package com.android.chrome | grep -m1 versionName | xargs)
echo "::notice title=Emulador::Pantalla: ${top:-ninguna} | Chrome: ${chrome:-no instalado}"
crash=$(grep -A12 "FATAL EXCEPTION" "$out/logcat.txt" | grep -A10 "Process: $app" | head -8 | tr '\n' ' ')
[ -z "$crash" ] || fail "La app se cerró: $crash"
echo "$top" | grep -qE "silkkasports|chrome" || fail "La app no quedó en pantalla: ${top:-ninguna}"
