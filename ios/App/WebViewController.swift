import UIKit
import WebKit
import WidgetKit

/// Muestra silkkasports.com y le presta al sitio lo que solo el iPhone puede hacer.
final class WebViewController: UIViewController {
    static let home = URL(string: "https://silkkasports.com")!
    static let hosts: Set<String> = ["silkkasports.com", "www.silkkasports.com"]

    private(set) lazy var web: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.applicationNameForUserAgent = "SilkkaiOS/1.0"
        configuration.limitsNavigationsToAppBoundDomains = true
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "silkka")
        // El iPhone no tiene `navigator.vibrate`: la web lo usa al anotar y al escanear, y aquí se vuelve vibración del teléfono.
        configuration.userContentController.addUserScript(WKUserScript(source: """
            navigator.vibrate = (pattern) => {
              window.webkit.messageHandlers.silkka.postMessage({ type: "vibrate", pattern: [pattern].flat() }).catch(() => {});
              return true;
            };
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never
        return web
    }()

    private lazy var offline: UIView = {
        let title = UILabel()
        title.text = "Estás sin señal"
        title.font = .preferredFont(forTextStyle: .title2)
        title.textColor = .white
        let text = UILabel()
        text.text = "Silkka se abre en cuanto regrese tu conexión."
        text.font = .preferredFont(forTextStyle: .body)
        text.textColor = .lightGray
        text.numberOfLines = 0
        text.textAlignment = .center
        var style = UIButton.Configuration.filled()
        style.title = "Reintentar"
        style.baseBackgroundColor = UIColor(red: 0.545, green: 0.984, blue: 0.106, alpha: 1)
        style.baseForegroundColor = .black
        style.cornerStyle = .capsule
        let button = UIButton(configuration: style, primaryAction: UIAction { [weak self] _ in self?.retry() })
        let stack = UIStackView(arrangedSubviews: [title, text, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 16
        stack.isHidden = true
        return stack
    }()

    private var themeColor: NSKeyValueObservation?
    private var lastTried = WebViewController.home
    private var savedFile: URL?
    private var previousBrightness: CGFloat?
    private(set) var showsCredential = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(named: "Fondo")
        for child in [web, offline] {
            child.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(child)
        }
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            offline.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            offline.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            offline.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
        ])
        // La franja de la hora toma el color de cada pantalla.
        themeColor = web.observe(\.themeColor) { [weak self] web, _ in
            Task { @MainActor in
                guard let self, let color = web.themeColor else { return }
                self.view.backgroundColor = color
                self.setNeedsStatusBarAppearanceUpdate()
            }
        }
        if web.url == nil && !web.isLoading { open("/inicio") }
    }

    override var preferredStatusBarStyle: UIStatusBarStyle {
        var white: CGFloat = 0
        view.backgroundColor?.getWhite(&white, alpha: nil)
        return white > 0.6 ? .darkContent : .lightContent
    }

    /// Solo rutas del propio sitio.
    func open(_ path: String) {
        guard path.hasPrefix("/"), let url = URL(string: path, relativeTo: Self.home)?.absoluteURL, Self.isOwn(url) else { return }
        lastTried = url
        web.load(URLRequest(url: url))
    }

    static func isOwn(_ url: URL) -> Bool { url.scheme == "https" && hosts.contains(url.host() ?? "") }

    private func retry() {
        offline.isHidden = true
        web.isHidden = false
        web.load(URLRequest(url: lastTried))
    }

    private func failed(_ error: Error) {
        let error = error as NSError
        // Solo por falta de red; no cuando otra navegación la reemplazó o se volvió descarga.
        guard error.domain == NSURLErrorDomain, error.code != NSURLErrorCancelled else { return }
        if let url = error.userInfo[NSURLErrorFailingURLErrorKey] as? URL, Self.isOwn(url) { lastTried = url }
        web.isHidden = true
        offline.isHidden = false
    }

    func credentialBrightness(_ on: Bool) {
        guard let screen = view.window?.windowScene?.screen else { return }
        if on {
            if previousBrightness == nil { previousBrightness = screen.brightness }
            screen.brightness = 1
        } else if let previous = previousBrightness {
            screen.brightness = previous
            previousBrightness = nil
        }
    }

    /// Una larga es error; varias, aviso o acierto; una corta, un toque.
    private func vibrate(_ pattern: [Double]) {
        guard let first = pattern.first, first > 0 else { return }
        if first >= 150 { UINotificationFeedbackGenerator().notificationOccurred(pattern.count > 1 ? .warning : .error) }
        else if pattern.count > 1 { UINotificationFeedbackGenerator().notificationOccurred(.success) }
        else { UIImpactFeedbackGenerator(style: .medium).impactOccurred() }
    }

    private func printPage() async {
        await withCheckedContinuation { done in
            let printer = UIPrintInteractionController.shared
            printer.printFormatter = web.viewPrintFormatter()
            if !printer.present(animated: true, completionHandler: { _, _, _ in done.resume() }) { done.resume() }
        }
    }
}

// MARK: - Lo que la web le pide al iPhone (ver apps/web/src/lib/native.ts)

extension WebViewController: WKScriptMessageHandlerWithReply {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        let origin = message.frameInfo.securityOrigin
        guard message.frameInfo.isMainFrame, origin.protocol == "https", Self.hosts.contains(origin.host),
              let body = message.body as? [String: Any], let type = body["type"] as? String else { return (nil, "no permitido") }
        switch type {
        case "matches":
            MatchStore.matches = (body["matches"] as? [[String: Any]] ?? []).compactMap(Match.init(web:))
            WidgetCenter.shared.reloadAllTimelines()
            await Reminders.refresh()
            return (await Reminders.state(), nil)
        case "reminders":
            await Reminders.turn(on: body["on"] as? Bool ?? false)
            return (await Reminders.state(), nil)
        case "credential":
            showsCredential = body["visible"] as? Bool ?? false
            credentialBrightness(showsCredential)
            return (nil, nil)
        case "vibrate":
            vibrate(body["pattern"] as? [Double] ?? [])
            return (nil, nil)
        case "print":
            await printPage()
            return (nil, nil)
        default:
            return (nil, "desconocido")
        }
    }
}

// MARK: - Navegación

extension WebViewController: WKNavigationDelegate, WKDownloadDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url else { return .cancel }
        if action.shouldPerformDownload { return .download }
        if action.targetFrame?.isMainFrame == false || Self.isOwn(url) || ["about", "blob"].contains(url.scheme) { return .allow }
        openOutside(url)
        return .cancel
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        response.canShowMIMEType ? .allow : .download
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        // Otra página cargó completa: la credencial ya no está en pantalla.
        showsCredential = false
        credentialBrightness(false)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    private func openOutside(_ url: URL) {
        // Correo, teléfono, WhatsApp y otros sitios se abren en su app o en Safari.
        if ["https", "mailto", "tel"].contains(url.scheme) { UIApplication.shared.open(url) }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        savedFile = folder.appending(path: suggestedFilename)
        return savedFile
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let savedFile else { return }
        let share = UIActivityViewController(activityItems: [savedFile], applicationActivities: nil)
        present(share, animated: true)
    }
}

// MARK: - Ventanas y cámara

extension WebViewController: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if Self.isOwn(url) { webView.load(action.request) } else { openOutside(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        _ = await ask(message, cancel: false)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await ask(message, cancel: true)
    }

    private func ask(_ message: String, cancel: Bool) async -> Bool {
        await withCheckedContinuation { answer in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            if cancel { alert.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in answer.resume(returning: false) }) }
            alert.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in answer.resume(returning: true) })
            present(alert, animated: true)
        }
    }

    // El iPhone ya pregunta por la cámara una vez; aquí se evita la segunda pregunta para el propio sitio.
    func webView(_ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin, initiatedBy frame: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision {
        type == .camera && frame.isMainFrame && Self.hosts.contains(origin.host) ? .grant : .deny
    }
}
