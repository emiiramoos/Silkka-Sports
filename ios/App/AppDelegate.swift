import UIKit
import UserNotifications

@main
final class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    // Con la app abierta el aviso también se ve.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }

    @MainActor
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        if let path = response.notification.request.content.userInfo["path"] as? String { SceneDelegate.open(path) }
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private static let web = WebViewController()

    @MainActor static func open(_ path: String) { web.open(path) }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.rootViewController = Self.web
        window.makeKeyAndVisible()
        self.window = window
        if let item = options.shortcutItem { Self.open(item.type) }
        else if let url = options.urlContexts.first?.url { Self.open(url.path) }
    }

    // Tocar el widget: `silkka-widget:///arbitro/partido/…`.
    func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
        if let url = contexts.first?.url { Self.open(url.path) }
    }

    func windowScene(_ scene: UIWindowScene, performActionFor item: UIApplicationShortcutItem) async -> Bool {
        Self.open(item.type)
        return true
    }

    func sceneWillResignActive(_ scene: UIScene) { Self.web.credentialBrightness(false) }
    func sceneDidBecomeActive(_ scene: UIScene) { if Self.web.showsCredential { Self.web.credentialBrightness(true) } }
}
