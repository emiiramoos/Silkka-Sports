import UserNotifications
import Vision
import WebKit
import XCTest
@testable import Silkka

/// Corre dentro de la app en el simulador y contra el sitio publicado.
@MainActor
final class SilkkaTests: XCTestCase {
    private var controller: WebViewController {
        let scene = UIApplication.shared.connectedScenes.first as! UIWindowScene
        return scene.windows.first { $0.rootViewController is WebViewController }!.rootViewController as! WebViewController
    }

    private func js(_ code: String) async throws -> Any? {
        try await controller.web.callAsyncJavaScript(code, contentWorld: .page)
    }

    /// Espera a que se cumpla una condición en la página y devuelve lo que se lee.
    @discardableResult
    private func wait(_ condition: String, seconds: Int = 40) async throws -> String {
        for _ in 0..<seconds {
            if (try? await js("return Boolean(\(condition))")) as? Bool == true { return try await text() }
            try await Task.sleep(for: .seconds(1))
        }
        let seen = (try? await text()) ?? "nada"
        XCTFail("No se cumplió: \(condition) | \(controller.web.url?.absoluteString ?? "-") | \(seen.replacingOccurrences(of: "\n", with: " / ").prefix(300))")
        throw CancellationError()
    }

    private func text() async throws -> String { try await js("return document.body.innerText") as? String ?? "" }

    func test1AbreEnEntrarYRespetaLaFranjaDeLaHora() async throws {
        try await wait("location.pathname === '/entrar' && document.querySelector('input[type=password]')")
        let view = controller.view!
        XCTAssertEqual(controller.web.frame.minY, view.safeAreaInsets.top, accuracy: 1)
        XCTAssertGreaterThan(view.safeAreaInsets.top, 0)
        // El anti-bots tiene que poder dibujarse: sin él nadie puede entrar.
        try await wait("window.turnstile")
        print("SILKKA pantalla:", try await text().replacingOccurrences(of: "\n", with: " | ").prefix(400))
    }

    func test2LaWebReconoceLaAppYNoVende() async throws {
        controller.open("/precios")
        try await wait("location.pathname === '/entrar'")
        let instalar = try await js("return document.querySelectorAll('a[href=\"/precios\"]').length") as? Int
        XCTAssertEqual(instalar, 0)
    }

    func test3GuardaLaPaginaParaAbrirSinSenal() async throws {
        try await wait("navigator.serviceWorker")
        let ready = try await js("return Boolean((await navigator.serviceWorker.ready).active)") as? Bool
        XCTAssertEqual(ready, true)
    }

    func test4PartidosAvisosYWidget() async throws {
        try await wait("window.webkit.messageHandlers.silkka")
        let at = (Date.now.timeIntervalSince1970 + 7200) * 1000
        let reply = try await js("""
        return await window.webkit.messageHandlers.silkka.postMessage({ type: "matches", matches: [
          { id: "b", title: "Halcones vs Leones", when: "mañana", place: "Cancha 2", at: \(at + 9_000_000), path: "/arbitro/partido/b" },
          { id: "a", title: "Valle vs Sierra", when: "hoy", place: "Cancha 1", at: \(at), path: "/arbitro/partido/a" },
          { id: "malo", title: "x", at: \(at), path: "https://otro.sitio" }] })
        """) as? [String: Bool]
        XCTAssertNotNil(reply?["on"])
        let vibrates = try await js("return navigator.vibrate([70, 40, 70])") as? Bool
        XCTAssertEqual(vibrates, true)
        XCTAssertEqual(MatchStore.matches.map(\.id), ["a", "b"])
        MatchStore.matches = []
    }

    func test5ElAvisoSaleUnaHoraAntes() throws {
        let now = Date.now
        let match = { (id: String, hours: Double) in Match(id: id, title: "Valle vs Sierra", when: "hoy, 10:00 a.m.", place: "Cancha 1", at: now.addingTimeInterval(hours * 3600), path: "/arbitro/partido/\(id)") }
        let requests = Reminders.requests(for: [match("pronto", 0.5), match("bien", 3)], now: now)
        XCTAssertEqual(requests.map(\.identifier), ["bien"])
        XCTAssertEqual(requests[0].content.body, "Valle vs Sierra · hoy, 10:00 a.m. · Cancha 1")
        let fires = try XCTUnwrap((requests[0].trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate())
        XCTAssertEqual(fires.timeIntervalSince(now), 7200, accuracy: 2)
    }

    func test6SoloAbreRutasPropias() {
        XCTAssertTrue(WebViewController.isOwn(URL(string: "https://silkkasports.com/arbitro")!))
        for other in ["http://silkkasports.com/", "https://silkkasports.com.otro.mx/", "https://otro.mx/silkkasports.com"] {
            XCTAssertFalse(WebViewController.isOwn(URL(string: other)!))
        }
        let before = controller.web.url
        controller.open("//otro.mx/arbitro")
        XCTAssertEqual(controller.web.url?.host(), before?.host())
    }

    /// Lee la pantalla como la vería una persona: sirve también donde no se puede preguntar a la página.
    private func read(_ web: WKWebView) async throws -> String {
        let image = try await web.takeSnapshot(configuration: nil)
        let request = VNRecognizeTextRequest()
        request.recognitionLanguages = ["es-ES"]
        try VNImageRequestHandler(cgImage: XCTUnwrap(image.cgImage)).perform([request])
        return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " | ")
    }

    /// Diagnóstico: el anti-bots dentro de la app contra un navegador sin nuestras opciones.
    func test7AntiBots() async throws {
        controller.open("/entrar")
        try await wait("window.turnstile")
        _ = try await js("""
        window.seen = [];
        addEventListener("message", (e) => { if (e.origin.includes("cloudflare")) window.seen.push([e.data?.event, e.data?.code, e.data?.mode].filter(Boolean).join(":")); });
        """)
        let plain = WKWebView(frame: controller.web.frame)
        controller.view.addSubview(plain)
        plain.load(URLRequest(url: URL(string: "https://silkkasports.com/entrar")!))
        controller.web.isHidden = false
        try await Task.sleep(for: .seconds(45))
        print("SILKKA sin opciones:", try await read(plain))
        plain.removeFromSuperview()
        try await Task.sleep(for: .seconds(15))
        let seen = try await js("return JSON.stringify({ seen: window.seen.slice(0, 40), token: !!document.querySelector('[name=cf-turnstile-response]')?.value, agent: navigator.userAgent, frames: document.querySelectorAll('iframe').length })") as? String
        print("SILKKA en la app:", try await read(controller.web))
        print("SILKKA mensajes:", seen ?? "-")
    }
}
