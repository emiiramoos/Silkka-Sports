import UserNotifications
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

    /// Abre una ruta y espera a que sea otra página: sin la marca se revisaría la anterior.
    private func go(_ path: String, until condition: String) async throws {
        _ = try? await js("window.anterior = true")
        controller.open(path)
        try await wait("!window.anterior && (\(condition))")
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
        try await go("/precios", until: "location.pathname === '/entrar'")
        let instalar = try await js("return document.querySelectorAll('a[href=\"/precios\"]').length") as? Int
        XCTAssertEqual(instalar, 0)
    }

    func test3GuardaLaPaginaParaAbrirSinSenal() async throws {
        try await go("/entrar", until: "navigator.serviceWorker.controller")
        let saved = try await js("return (await Promise.all((await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).length))).reduce((a, b) => a + b, 0)") as? Int
        XCTAssertGreaterThan(saved ?? 0, 5)
    }

    func test4PartidosAvisosYWidget() async throws {
        try await go("/entrar", until: "document.querySelector('input[type=password]')")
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

    /// Diagnóstico: el anti-bots con y sin las opciones de la app. La página deja su respuesta en el título,
    /// lo único que se puede leer de un navegador sin dominios propios. La llave del sitio es pública.
    func test7AntiBots() async throws {
        let page = """
        <!doctype html><title>cargando</title><div id="caja"></div><script>
        const log = []; const say = (x) => { log.push(x); document.title = log.join(" "); };
        addEventListener("message", (e) => { if (e.origin.includes("cloudflare") && e.data?.event) say(e.data.event); });
        function listo() { turnstile.render("#caja", { sitekey: "0x4AAAAAAHIRig6_KioEJZdK", action: "login",
          callback: () => say("PASO"), "error-callback": (c) => say("ERROR" + c), "before-interactive-callback": () => say("PIDE-TOQUE"), "timeout-callback": () => say("TIEMPO") }); }
        </script><script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=listo" async onerror="say('NO-CARGO')"></script>
        """
        let limited = WKWebViewConfiguration()
        limited.limitsNavigationsToAppBoundDomains = true
        let named = WKWebViewConfiguration()
        named.limitsNavigationsToAppBoundDomains = true
        named.applicationNameForUserAgent = "SilkkaiOS/1.0"
        let tries = [("sin opciones", WKWebViewConfiguration()), ("con dominios", limited), ("con dominios y nombre", named)].map { name, configuration in
            let web = WKWebView(frame: controller.view.bounds, configuration: configuration)
            controller.view.addSubview(web)
            web.loadHTMLString(page, baseURL: WebViewController.home)
            return (name, web)
        }
        try await Task.sleep(for: .seconds(40))
        for (name, web) in tries {
            print("SILKKA anti-bots \(name):", (web.title ?? "-").suffix(300))
            web.removeFromSuperview()
        }
        try await go("/entrar", until: "window.turnstile")
        try await Task.sleep(for: .seconds(25))
        let real = try await js("return JSON.stringify({ paso: !!document.querySelector('[name=cf-turnstile-response]')?.value, agente: navigator.userAgent })") as? String
        print("SILKKA anti-bots en Entrar:", real ?? "-")
    }
}
