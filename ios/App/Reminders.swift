import UserNotifications

/// Avisos en el propio teléfono, una hora antes de cada partido. No pasan por ningún servidor.
enum Reminders {
    static let lead: TimeInterval = 3600

    static func requests(for matches: [Match], now: Date = .now) -> [UNNotificationRequest] {
        // iOS guarda como máximo 64 avisos pendientes por app.
        matches.filter { $0.at.addingTimeInterval(-lead) > now }.prefix(60).map { match in
            let content = UNMutableNotificationContent()
            content.title = "Tu partido es en 1 hora"
            content.body = [match.title, match.when, match.place].filter { !$0.isEmpty }.joined(separator: " · ")
            content.sound = .default
            content.userInfo = ["path": match.path]
            let date = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: match.at.addingTimeInterval(-lead))
            return UNNotificationRequest(identifier: match.id, content: content,
                                         trigger: UNCalendarNotificationTrigger(dateMatching: date, repeats: false))
        }
    }

    static func refresh() async {
        let center = UNUserNotificationCenter.current()
        center.removeAllPendingNotificationRequests()
        guard MatchStore.remindersOn else { return }
        for request in requests(for: MatchStore.matches) { try? await center.add(request) }
    }

    /// El permiso se pide solo cuando la persona enciende los avisos.
    static func turn(on: Bool) async {
        let granted = on ? (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false : false
        MatchStore.remindersOn = granted
        await refresh()
    }

    static func state() async -> [String: Bool] {
        let denied = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .denied
        return ["on": MatchStore.remindersOn && !denied, "denied": denied]
    }
}
