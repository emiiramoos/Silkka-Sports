import UIKit

/// Direcciones y colores de la app. Si cambia el dominio, se cambia aquí y en WKAppBoundDomains (project.yml).
enum Silkka {
    static let host = "silkkasports.com"
    static let hosts: Set<String> = ["silkkasports.com", "www.silkkasports.com"]
    /// La web reconoce la app por `?origen=ios` y por el agente: ahí no se vende ni se muestran precios (regla 3.1.1 de Apple).
    static let origin = URLQueryItem(name: "origen", value: "ios")
    static let userAgent = "SilkkaiOS/1.0"
    static let background = UIColor(named: "Fondo") ?? UIColor(red: 10/255, green: 13/255, blue: 11/255, alpha: 1)

    static var home: URL { page("/inicio") }

    static func page(_ path: String) -> URL {
        var parts = URLComponents()
        parts.scheme = "https"; parts.host = host; parts.path = path
        parts.queryItems = [origin]
        return parts.url!
    }

    static func url(forShortcut type: String) -> URL {
        switch type {
        case "partidos": return page("/arbitro")
        case "credencial": return page("/mi-credencial")
        default: return home
        }
    }

    static func isOwn(_ url: URL?) -> Bool {
        guard let url, url.scheme == "https", let host = url.host?.lowercased() else { return false }
        return hosts.contains(host)
    }

    /// Un enlace de silkkasports.com abierto desde fuera: se le pone la marca de la app.
    static func inApp(_ link: URL) -> URL {
        guard isOwn(link), var parts = URLComponents(url: link, resolvingAgainstBaseURL: false) else { return home }
        var items = parts.queryItems ?? []
        if !items.contains(where: { $0.name == origin.name }) { items.append(origin) }
        parts.queryItems = items
        return parts.url ?? home
    }
}
