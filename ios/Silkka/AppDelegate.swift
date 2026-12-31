import UIKit

/// Silkka para iPhone: abre https://silkkasports.com dentro de la app, con funciones del teléfono
/// (accesos rápidos, vibración al escanear, compartir, descargas y aviso sin señal).
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        UISceneConfiguration(name: "Default", sessionRole: connectingSceneSession.role)
    }
}
