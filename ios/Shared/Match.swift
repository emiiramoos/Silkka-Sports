import Foundation

/// Un partido que viene. Lo manda la web; lo usan los avisos y el widget.
struct Match: Codable, Equatable {
    let id: String
    let title: String
    let when: String
    let place: String
    let at: Date
    let path: String

    init(id: String, title: String, when: String, place: String, at: Date, path: String) {
        (self.id, self.title, self.when, self.place, self.at, self.path) = (id, title, when, place, at, path)
    }

    init?(web: [String: Any]) {
        guard let id = web["id"] as? String, let title = web["title"] as? String, let at = web["at"] as? Double,
              let path = web["path"] as? String, path.hasPrefix("/"), !path.hasPrefix("//") else { return nil }
        self.init(id: id, title: title, when: web["when"] as? String ?? "", place: web["place"] as? String ?? "",
                  at: Date(timeIntervalSince1970: at / 1000), path: path)
    }
}

/// Lo que comparten la app y el widget.
enum MatchStore {
    static let defaults = UserDefaults(suiteName: "group.com.silkkasports.app") ?? .standard

    static var matches: [Match] {
        get { defaults.data(forKey: "matches").flatMap { try? JSONDecoder().decode([Match].self, from: $0) } ?? [] }
        set { defaults.set(try? JSONEncoder().encode(newValue.sorted { $0.at < $1.at }), forKey: "matches") }
    }

    static var remindersOn: Bool {
        get { defaults.bool(forKey: "reminders") }
        set { defaults.set(newValue, forKey: "reminders") }
    }
}
