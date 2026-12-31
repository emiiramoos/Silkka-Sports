#!/usr/bin/env bash
# Instala la app en el iPhone más grande del simulador, la abre y toma capturas.
# Falla si la app se cierra. Los avisos salen como anotaciones de GitHub.
set -u
out=ios/capturas
app=ios/build/Build/Products/Release-iphonesimulator/Silkka.app
mkdir -p "$out"
fail() { echo "::error title=Simulador::$1"; exit 1; }

device=$(xcrun simctl list devices available -j | python3 -c '
import json,sys
d=json.load(sys.stdin)["devices"]
phones=[(r,x) for r,l in d.items() if "iOS" in r for x in l if x["name"].startswith("iPhone")]
pick=lambda n:[p for p in phones if n in p[1]["name"]]
best=(pick("Pro Max") or pick("Plus") or phones)[-1]
print(best[1]["udid"], best[1]["name"], sep="|")')
udid=${device%%|*}; name=${device#*|}
[ -n "$udid" ] || fail "No hay iPhone en el simulador"
echo "::notice title=Simulador::$name"
xcrun simctl boot "$udid" || true
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app" || fail "No se pudo instalar"
xcrun simctl launch "$udid" com.silkkasports.app || fail "No se pudo abrir"
sleep 4; xcrun simctl io "$udid" screenshot "$out/1-arranque.png"
sleep 20; xcrun simctl io "$udid" screenshot "$out/2-abierta.png"
# Si sigue viva, el sistema la tiene en la lista de procesos del simulador.
xcrun simctl spawn "$udid" launchctl list | grep -i silkkasports > "$out/proceso.txt" || fail "La app se cerró"
xcrun simctl spawn "$udid" log show --last 2m --predicate 'process == "Silkka"' --style compact > "$out/registro.txt" 2>/dev/null || true
grep -E "Silkka (no )?abrió" "$out/registro.txt" | head -5
opened=$(grep -m1 "Silkka abrió" "$out/registro.txt" | sed 's/.*Silkka abrió: //')
failed=$(grep -m1 "Silkka no abrió" "$out/registro.txt" | sed 's/.*Silkka no abrió: //')
[ -n "$opened" ] || fail "La página no terminó de abrir ${failed:+($failed)}"
echo "::notice title=Página abierta::$opened"
echo "::notice title=Simulador::La app sigue abierta después de 24 s. Capturas en el artefacto silkka-ios-simulador."
