import SwiftUI
import WidgetKit

struct NextMatchEntry: TimelineEntry {
    let date: Date
    let match: Match?
}

struct NextMatchProvider: TimelineProvider {
    static let sample = Match(id: "ejemplo", title: "Atlético Valle vs Titanes Sierra", when: "sáb 9 ene, 08:00 a.m.", place: "Cancha 1", at: .now, path: "/arbitro")

    func placeholder(in context: Context) -> NextMatchEntry { NextMatchEntry(date: .now, match: Self.sample) }

    func getSnapshot(in context: Context, completion: @escaping (NextMatchEntry) -> Void) {
        completion(NextMatchEntry(date: .now, match: context.isPreview ? Self.sample : Self.entries(MatchStore.matches)[0].match))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NextMatchEntry>) -> Void) {
        completion(Timeline(entries: Self.entries(MatchStore.matches), policy: .never))
    }

    /// Cada partido se queda hasta una hora después de empezar; luego sigue el siguiente.
    static func entries(_ matches: [Match], now: Date = .now) -> [NextMatchEntry] {
        let ends = matches.map { $0.at.addingTimeInterval(3600) }.filter { $0 > now }
        return ([now] + ends.prefix(20)).map { date in
            NextMatchEntry(date: date, match: matches.first { $0.at.addingTimeInterval(3600) > date })
        }
    }
}

struct NextMatchView: View {
    @Environment(\.widgetFamily) private var family
    let entry: NextMatchEntry
    private let volt = Color(red: 0.545, green: 0.984, blue: 0.106)

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if family != .accessoryRectangular {
                Label("Próximo partido", systemImage: "sportscourt.fill").font(.caption.weight(.semibold)).foregroundStyle(volt)
                Spacer(minLength: 0)
            }
            if let match = entry.match {
                Text(match.title).font(.headline).lineLimit(family == .systemSmall ? 3 : 2).minimumScaleFactor(0.8)
                Text(match.when).font(.caption)
                if !match.place.isEmpty && family != .accessoryRectangular { Text(match.place).font(.caption2).opacity(0.7).lineLimit(1) }
            } else {
                Text("Sin partidos próximos").font(.headline)
            }
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .containerBackground(Color(red: 0.039, green: 0.051, blue: 0.043), for: .widget)
        .widgetURL(URL(string: "silkka-widget://\(entry.match?.path ?? "/arbitro")"))
    }
}

@main
struct SilkkaWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "proximo-partido", provider: NextMatchProvider()) { NextMatchView(entry: $0) }
            .configurationDisplayName("Próximo partido")
            .description("El siguiente partido que te toca arbitrar.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}
