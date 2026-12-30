#!/usr/bin/env bash
# Instala la app en el emulador, la abre y falla si se cierra o no llega a mostrarse.
# Los avisos salen como anotaciones de GitHub para leer el motivo sin bajar archivos.
set -u
app=com.silkkasports.app
out=android/capturas
mkdir -p "$out"
fail() { echo "::error title=Emulador::$1"; exit 1; }

adb install -r android/app/build/outputs/apk/debug/app-debug.apk || fail "No se pudo instalar"
# Un teléfono nuevo muestra la bienvenida de Chrome la primera vez; aquí se salta para llegar a Silkka.
adb shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb logcat -c
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$app/com.google.androidbrowserhelper.trusted.LauncherActivity" | tee "$out/inicio.txt"
sleep 3; adb exec-out screencap -p > "$out/1-arranque.png"
sleep 25; adb exec-out screencap -p > "$out/2-abierta.png"
adb shell uiautomator dump /sdcard/pantalla.xml >/dev/null 2>&1; adb exec-out cat /sdcard/pantalla.xml > "$out/pantalla.xml"
adb shell dumpsys activity activities > "$out/actividades.txt"
adb logcat -d > "$out/logcat.txt"

top=$(grep -m1 -iE "topResumedActivity|mResumedActivity|ResumedActivity:" "$out/actividades.txt" | xargs)
chrome=$(adb shell dumpsys package com.android.chrome | grep -m1 versionName | xargs)
echo "::notice title=Emulador::Pantalla: ${top:-ninguna} | Chrome: ${chrome:-no instalado}"
texts=$(grep -oE 'text="[^"]+"' "$out/pantalla.xml" | sed 's/^text="//; s/"$//' | head -14 | paste -sd'|' -)
echo "::notice title=Se lee en pantalla::${texts:-nada}"
crash=$(grep -A12 "FATAL EXCEPTION" "$out/logcat.txt" | grep -A10 "Process: $app" | head -8 | tr '\n' ' ')
[ -z "$crash" ] || fail "La app se cerró: $crash"
echo "$top" | grep -qE "silkkasports|chrome" || fail "La app no quedó en pantalla: ${top:-ninguna}"
echo "$texts" | grep -qiE "correo electr|contrase|silkka" || fail "Silkka no se ve en pantalla: ${texts:-nada}"
