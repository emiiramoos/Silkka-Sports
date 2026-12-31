import UIKit

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private let web = WebViewController()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = web
        window.backgroundColor = Silkka.background
        window.makeKeyAndVisible()
        self.window = window

        if let item = connectionOptions.shortcutItem {
            web.start(at: Silkka.url(forShortcut: item.type))
        } else if let link = connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb })?.webpageURL {
            web.start(at: Silkka.inApp(link))
        } else if let link = connectionOptions.urlContexts.first?.url {
            web.start(at: Silkka.inApp(link))
        } else {
            web.start(at: Silkka.home)
        }
    }

    /// Accesos rápidos del icono con la app ya abierta.
    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        web.open(Silkka.url(forShortcut: shortcutItem.type))
        completionHandler(true)
    }

    /// Enlaces de silkkasports.com (cuando se active el enlace universal con la cuenta de Apple).
    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        if let link = userActivity.webpageURL { web.open(Silkka.inApp(link)) }
    }
}
