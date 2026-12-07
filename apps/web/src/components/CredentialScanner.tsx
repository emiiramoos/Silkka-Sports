import { useEffect, useRef, useState } from "react";
import { Button } from "@silkka/ui";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorConstructor = new (options: { formats: string[] }) => Detector;
type Torch = MediaTrackConstraintSet & { torch: boolean };

export function CredentialScanner({ onRead }: { onRead: (value: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<MediaStreamTrack>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torch, setTorch] = useState(false);
  const [message, setMessage] = useState("Abriendo cámara…");

  useEffect(() => {
    let alive = true;
    let frame = 0;
    let stream: MediaStream | undefined;
    const element = video.current;
    if (!element) return;

    async function start(element: HTMLVideoElement) {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("camera-unavailable");
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (!alive) {
          stream.getTracks().forEach((item) => item.stop());
          return;
        }
        track.current = stream.getVideoTracks()[0] ?? null;
        const capabilities = track.current?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
        setTorchAvailable(capabilities?.torch === true);
        element.srcObject = stream;
        await element.play();
        if (!alive) return;
        const BarcodeDetector = (globalThis as typeof globalThis & { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
        let detector: Detector | undefined;
        try { if (BarcodeDetector) detector = new BarcodeDetector({ formats: ["qr_code"] }); } catch { /* Usa jsQR si QR no está disponible. */ }
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!detector && !context) throw new Error("camera-unavailable");
        let decode: typeof import("jsqr").default | undefined;
        let lastFrame = 0;
        setMessage("Coloca el código QR dentro de la cámara.");

        async function scan(timestamp: number) {
          if (!alive) return;
          if (timestamp - lastFrame >= 125 && element.videoWidth > 0) {
            lastFrame = timestamp;
            try {
              let value: string | undefined;
              if (detector) {
                try { value = (await detector.detect(element))[0]?.rawValue; }
                catch { detector = undefined; }
              }
              if (!detector && context) {
                decode ??= (await import("jsqr")).default;
                const scale = Math.min(1, 720 / Math.max(element.videoWidth, element.videoHeight));
                canvas.width = Math.round(element.videoWidth * scale);
                canvas.height = Math.round(element.videoHeight * scale);
                context.drawImage(element, 0, 0, canvas.width, canvas.height);
                const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
                value = decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: "dontInvert" })?.data;
              }
              if (value && alive) {
                stream?.getTracks().forEach((item) => item.stop());
                onRead(value);
                return;
              }
            } catch {
              if (alive) setMessage("No se pudo leer la cámara. Cierra el escáner e intenta otra vez o usa el registro manual.");
              stream?.getTracks().forEach((item) => item.stop());
              setTorchAvailable(false);
              return;
            }
          }
          if (alive) frame = requestAnimationFrame((next) => void scan(next));
        }

        frame = requestAnimationFrame((timestamp) => void scan(timestamp));
      } catch (error) {
        stream?.getTracks().forEach((item) => item.stop());
        if (alive) {
          setTorchAvailable(false);
          setMessage(error instanceof DOMException && error.name === "NotAllowedError"
            ? "Permite el acceso a la cámara en los permisos de este sitio y vuelve a abrir el escáner. También puedes usar el registro manual."
            : "Cámara no disponible. Comprueba que el sitio use HTTPS o usa el registro manual.");
        }
      }
    }

    void start(element);
    return () => {
      alive = false;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((item) => item.stop());
      track.current = null;
    };
  }, [onRead]);

  async function toggleTorch() {
    try {
      await track.current?.applyConstraints({ advanced: [{ torch: !torch } as Torch] });
      setTorch(!torch);
    } catch {
      setTorchAvailable(false);
      setMessage("La linterna no está disponible en esta cámara.");
    }
  }

  return <div className="sk-stack">
    <video ref={video} className="credential-camera" muted playsInline aria-label="Vista de la cámara" />
    <p role="status">{message}</p>
    {torchAvailable && <Button aria-pressed={torch} onClick={() => void toggleTorch()}>Linterna</Button>}
  </div>;
}
