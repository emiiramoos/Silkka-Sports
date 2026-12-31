import UIKit
import WebKit

/// La pantalla única de la app: la web de Silkka con lo que el teléfono le agrega.
final class WebViewController: UIViewController {
    private var webView: WKWebView!
    private let offline = OfflineView()
    private let refresh = UIRefreshControl()
    private let haptics = UINotificationFeedbackGenerator()
    private let tap = UIImpactFeedbackGenerator(style: .medium)
    private var pending: URL?
    private var downloads: [WKDownload: URL] = [:]

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func loadView() {
        let config = WKWebViewConfiguration()
        // Con dominios propios (WKAppBoundDomains) iOS deja que la web guarde partidos para usarlos sin señal.
        config.limitsNavigationsToAppBoundDomains = true
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.applicationNameForUserAgent = Silkka.userAgent
        config.websiteDataStore = .default()

        let bridge = config.userContentController
        bridge.addUserScript(WKUserScript(source: Self.polyfills, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        bridge.add(WeakHandler(self), name: "silkkaHaptic")
        bridge.add(WeakHandler(self), name: "silkkaShare")

        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = Silkka.background
        webView.scrollView.backgroundColor = Silkka.background
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        #if DEBUG
        if #available(iOS 16.4, *) { webView.isInspectable = true }
        #endif

        refresh.tintColor = .white
        refresh.addTarget(self, action: #selector(reload), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        let root = UIView()
        root.backgroundColor = Silkka.background
        root.addSubview(webView)
        root.addSubview(offline)
        webView.translatesAutoresizingMaskIntoConstraints = false
        offline.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: root.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            offline.topAnchor.constraint(equalTo: root.topAnchor),
            offline.bottomAnchor.constraint(equalTo: root.bottomAnchor),
            offline.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            offline.trailingAnchor.constraint(equalTo: root.trailingAnchor),
        ])
        offline.isHidden = true
        offline.onRetry = { [weak self] in self?.reload() }
        view = root
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        if let url = pending { pending = nil; webView.load(URLRequest(url: url)) }
    }

    func start(at url: URL) {
        if isViewLoaded { webView.load(URLRequest(url: url)) } else { pending = url }
    }

    func open(_ url: URL) { start(at: url) }

    @objc private func reload() {
        offline.isHidden = true
        if webView.url == nil { webView.load(URLRequest(url: pendingOrHome)) } else { webView.reload() }
    }

    private var pendingOrHome: URL { pending ?? Silkka.home }

    private func openOutside(_ url: URL) {
        UIApplication.shared.open(url, options: [:], completionHandler: nil)
    }

    /// Solo se avisa cuando la página no pudo ni empezar a abrir por falta de red.
    /// Si la web ya la guardó para usarse sin señal, el teléfono la abre solo y este aviso no sale.
    private func showOffline(_ error: Error, starting: Bool) {
        refresh.endRefreshing()
        let network = [NSURLErrorNotConnectedToInternet, NSURLErrorNetworkConnectionLost, NSURLErrorTimedOut,
                       NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost, NSURLErrorDNSLookupFailed]
        let error = error as NSError
        if starting && error.domain == NSURLErrorDomain && network.contains(error.code) { offline.isHidden = false }
        NSLog("Silkka no abrió: %@ %ld", error.domain, error.code)
    }

    private func share(items: [Any], from point: CGPoint? = nil) {
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(origin: point ?? view.center, size: .zero)
        present(sheet, animated: true)
    }

    /// `navigator.vibrate` no existe en iPhone; aquí se vuelve vibración del teléfono.
    /// `navigator.share` se completa con la hoja de compartir del sistema cuando la web no la tiene.
    private static let polyfills = """
    (function () {
      var post = function (name, body) { try { window.webkit.messageHandlers[name].postMessage(body); } catch (e) {} };
      navigator.vibrate = function (pattern) { post('silkkaHaptic', Array.isArray(pattern) ? pattern : [pattern || 0]); return true; };
      if (!navigator.share) {
        var asData = function (file) {
          return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () { resolve({ name: file.name, type: file.type, data: String(reader.result).split(',')[1] }); };
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
        };
        navigator.share = function (data) {
          data = data || {};
          return Promise.all((data.files || []).map(asData)).then(function (files) {
            post('silkkaShare', { title: data.title || '', text: data.text || '', url: data.url || '', files: files });
          });
        };
        navigator.canShare = function () { return true; };
      }
    })();
    """
}

// MARK: - Navegación

extension WebViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, let scheme = url.scheme?.lowercased() else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(.download) }
        switch scheme {
        case "about", "blob", "data":
            return decisionHandler(.allow)
        case "https" where Silkka.isOwn(url):
            return decisionHandler(.allow)
        case "https" where action.targetFrame?.isMainFrame == false:
            // Marcos dentro de la página, como el anti-bots de Cloudflare (también va en WKAppBoundDomains).
            return decisionHandler(.allow)
        default:
            // Correo, teléfono, WhatsApp y cualquier otro sitio se abren fuera de la app.
            decisionHandler(.cancel)
            openOutside(url)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refresh.endRefreshing()
        offline.isHidden = true
        // ios/probar.sh lo busca en el registro para confirmar que la página abrió.
        NSLog("Silkka abrió: %@ · %@", webView.url?.path ?? "", webView.title ?? "")
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { showOffline(error, starting: false) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { showOffline(error, starting: true) }

    /// Si el sistema cierra la página por memoria, se vuelve a abrir en lugar de quedar en blanco.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }
}

// MARK: - Descargas (imágenes de la jornada, archivos)

extension WebViewController: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(suggestedFilename.isEmpty ? "silkka" : suggestedFilename)
        downloads[download] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: download) else { return }
        share(items: [file])
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: download)
    }
}

// MARK: - Ventanas, avisos y cámara

extension WebViewController: WKUIDelegate {
    /// Enlaces con target="_blank": los propios se abren aquí, los demás en Safari.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if Silkka.isOwn(url) { webView.load(action.request) } else { openOutside(url) }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Cancelar", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "Aceptar", style: .default) { _ in completionHandler(alert.textFields?.first?.text) })
        present(alert, animated: true)
    }

    /// La cámara se pide una vez al sistema (NSCameraUsageDescription); para silkkasports.com no se vuelve a preguntar.
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(Silkka.hosts.contains(origin.host.lowercased()) && type == .camera ? .grant : .prompt)
    }
}

// MARK: - Mensajes de la web

extension WebViewController: WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard Silkka.isOwn(message.frameInfo.request.url) || Silkka.isOwn(message.webView?.url) else { return }
        switch message.name {
        case "silkkaHaptic":
            let pattern = (message.body as? [NSNumber])?.map(\.intValue) ?? []
            // Dos golpes cortos = escaneo correcto; uno largo = error (ver lib/scan-feedback.ts).
            if pattern.count > 1 { haptics.notificationOccurred(.success) }
            else if (pattern.first ?? 0) >= 200 { haptics.notificationOccurred(.error) }
            else if (pattern.first ?? 0) > 0 { tap.impactOccurred() }
        case "silkkaShare":
            guard let body = message.body as? [String: Any] else { return }
            var items: [Any] = []
            if let text = body["text"] as? String, !text.isEmpty { items.append(text) }
            if let link = body["url"] as? String, let url = URL(string: link), !link.isEmpty { items.append(url) }
            for case let file as [String: Any] in body["files"] as? [Any] ?? [] {
                guard let data = (file["data"] as? String).flatMap({ Data(base64Encoded: $0) }) else { continue }
                let name = (file["name"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "silkka"
                let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
                if (try? data.write(to: url)) != nil { items.append(url) }
            }
            if items.isEmpty, let title = body["title"] as? String, !title.isEmpty { items.append(title) }
            if !items.isEmpty { share(items: items) }
        default:
            break
        }
    }
}

/// WKUserContentController retiene a quien escucha; esto evita que la pantalla nunca se libere.
private final class WeakHandler: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?
    init(_ target: WKScriptMessageHandler) { self.target = target }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(controller, didReceive: message)
    }
}

// MARK: - Sin señal

/// Se muestra cuando no hay conexión y la web todavía no guardó nada para usarse sin señal.
final class OfflineView: UIView {
    var onRetry: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = Silkka.background

        let logo = UIImageView(image: UIImage(named: "Logo"))
        logo.contentMode = .scaleAspectFit
        logo.heightAnchor.constraint(equalToConstant: 120).isActive = true

        let title = UILabel()
        title.text = "Sin conexión"
        title.font = .preferredFont(forTextStyle: .title2).withTraits(.traitBold)
        title.textColor = .white

        let detail = UILabel()
        detail.text = "Revisa tu señal o tu wifi. Si ya abriste tus partidos antes con señal, vuelve a intentar: Silkka los guarda en tu teléfono."
        detail.font = .preferredFont(forTextStyle: .body)
        detail.textColor = UIColor(white: 1, alpha: 0.75)
        detail.numberOfLines = 0
        detail.textAlignment = .center

        var style = UIButton.Configuration.filled()
        style.title = "Volver a intentar"
        style.baseBackgroundColor = .white
        style.baseForegroundColor = Silkka.background
        style.cornerStyle = .capsule
        style.contentInsets = NSDirectionalEdgeInsets(top: 12, leading: 24, bottom: 12, trailing: 24)
        let retry = UIButton(configuration: style, primaryAction: UIAction { [weak self] _ in self?.onRetry?() })

        let stack = UIStackView(arrangedSubviews: [logo, title, detail, retry])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 16
        stack.setCustomSpacing(28, after: detail)
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: layoutMarginsGuide.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: layoutMarginsGuide.trailingAnchor, constant: -16),
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) no se usa") }
}

private extension UIFont {
    func withTraits(_ traits: UIFontDescriptor.SymbolicTraits) -> UIFont {
        guard let descriptor = fontDescriptor.withSymbolicTraits(traits) else { return self }
        return UIFont(descriptor: descriptor, size: 0)
    }
}
