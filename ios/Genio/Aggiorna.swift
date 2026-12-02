import UIKit

// Aggiornamento all'apertura (variante C scelta da Daniele il 2/12/2026), come l'app per computer e quella Android:
// l'app legge versioni.json dall'ultima Release di GitHub; se la versione per iPhone e iPad è più nuova mostra
// "Serve la nuova versione di Genio" con il tasto che apre TestFlight. Su iPhone e iPad l'app non può installarsi
// da sola: l'aggiornamento lo fa TestFlight (che può anche farlo in automatico, se acceso nelle sue impostazioni).
enum Aggiorna {
    static let manifesto = URL(string: "https://github.com/danieledelprete4/genio-app/releases/latest/download/versioni.json")!
    // app TestFlight; se manca, la sua pagina sul sito di Apple
    static let testFlight = URL(string: "itms-beta://")!
    static let testFlightWeb = URL(string: "https://testflight.apple.com/")!

    /// "1.10.0" > "1.9.3"; testi strani non fanno mai aggiornare
    static func piuNuova(_ nuova: String?, di attuale: String) -> Bool {
        func parti(_ v: String?) -> [Int]? {
            guard let v = v?.trimmingCharacters(in: .whitespaces), v.range(of: #"^\d{1,4}\.\d{1,4}\.\d{1,4}$"#, options: .regularExpression) != nil else { return nil }
            return v.split(separator: ".").compactMap { Int($0) }
        }
        guard let a = parti(nuova), let b = parti(attuale) else { return false }
        for i in 0..<3 where a[i] != b[i] { return a[i] > b[i] }
        return false
    }

    /// versione per iPhone e iPad scritta in versioni.json, se più nuova di quella installata
    static func nuova(_ dati: Data, attuale: String) -> String? {
        guard let o = try? JSONSerialization.jsonObject(with: dati) as? [String: Any],
              let ios = o["ios"] as? [String: Any], let v = ios["versione"] as? String,
              piuNuova(v, di: attuale) else { return nil }
        return v
    }

    /// al massimo 3 secondi: senza rete o con GitHub lento Genio si apre come sempre
    static func cerca(attuale: String, fatto: @escaping (String?) -> Void) {
        var r = URLRequest(url: manifesto, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 3)
        r.httpMethod = "GET"
        URLSession.shared.dataTask(with: r) { d, resp, _ in
            let ok = (resp as? HTTPURLResponse)?.statusCode == 200
            let v = ok ? d.flatMap { nuova($0, attuale: attuale) } : nil
            DispatchQueue.main.async { fatto(v) }
        }.resume()
    }
}

// Schermata blu notte come il blocco: logo, titolo, testo, tasto bianco "Apri TestFlight" e "Più tardi"
final class AggiornaView: UIView {
    var apri: (() -> Void)?
    var dopo: (() -> Void)?

    private let sfondo = CAGradientLayer()
    private let testo = UILabel()

    init(versione: String, colore: UIColor) {
        super.init(frame: .zero)
        backgroundColor = colore
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        colore.getRed(&r, green: &g, blue: &b, alpha: &a)
        sfondo.colors = [UIColor(red: min(1, r * 1.15 + 0.01), green: min(1, g * 1.2 + 0.03), blue: min(1, b * 1.35 + 0.06), alpha: 1).cgColor,
                         colore.cgColor, UIColor(red: r * 0.66, green: g * 0.6, blue: b * 0.68, alpha: 1).cgColor]
        sfondo.locations = [0, 0.42, 1]
        layer.insertSublayer(sfondo, at: 0)

        let anello = UIView()
        anello.layer.cornerRadius = 28
        anello.layer.cornerCurve = .continuous
        anello.layer.borderWidth = 1.5
        anello.layer.borderColor = UIColor.white.withAlphaComponent(0.35).cgColor
        let icona = UIImageView(image: UIImage(systemName: "arrow.down.circle"))
        icona.tintColor = .white
        icona.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 46, weight: .light)
        icona.translatesAutoresizingMaskIntoConstraints = false
        anello.addSubview(icona)
        anello.translatesAutoresizingMaskIntoConstraints = false

        let titolo = UILabel()
        titolo.font = UIFontMetrics(forTextStyle: .title1).scaledFont(for: .systemFont(ofSize: 26, weight: .semibold))
        titolo.adjustsFontForContentSizeCategory = true
        titolo.textColor = .white
        titolo.textAlignment = .center
        titolo.numberOfLines = 0
        titolo.accessibilityTraits = .header
        titolo.text = "Serve la nuova versione di Genio"

        testo.font = .preferredFont(forTextStyle: .body)
        testo.adjustsFontForContentSizeCategory = true
        testo.textColor = UIColor.white.withAlphaComponent(0.88)
        testo.textAlignment = .center
        testo.numberOfLines = 0
        testo.text = "È pronta la versione \(versione). Aggiornala da TestFlight: ci vuole meno di un minuto e i tuoi dati restano."

        let mezzo = UIStackView(arrangedSubviews: [anello, titolo, testo])
        mezzo.axis = .vertical
        mezzo.alignment = .center
        mezzo.spacing = 14
        mezzo.setCustomSpacing(20, after: anello)

        let tasto = UIButton(type: .system)
        var c = UIButton.Configuration.filled()
        c.baseBackgroundColor = .white
        c.baseForegroundColor = colore
        c.cornerStyle = .fixed
        c.background.cornerRadius = 14
        c.buttonSize = .large
        c.imagePadding = 10
        c.image = UIImage(systemName: "arrow.up.forward.app")
        c.title = "Apri TestFlight"
        tasto.configuration = c
        tasto.configurationUpdateHandler = { b in
            var k = b.configuration
            k?.background.backgroundColor = b.isHighlighted ? UIColor(red: 0.91, green: 0.93, blue: 0.98, alpha: 1) : .white
            b.configuration = k
        }
        tasto.addAction(UIAction { [weak self] _ in self?.apri?() }, for: .touchUpInside)

        let dopoTasto = UIButton(type: .system)
        var e = UIButton.Configuration.plain()
        e.baseForegroundColor = .white
        e.buttonSize = .large
        var at = AttributedString("Più tardi")
        at.uiKit.underlineStyle = .single
        at.uiKit.font = UIFontMetrics(forTextStyle: .subheadline).scaledFont(for: .systemFont(ofSize: 15, weight: .semibold))
        e.attributedTitle = at
        dopoTasto.configuration = e
        dopoTasto.addAction(UIAction { [weak self] _ in self?.dopo?() }, for: .touchUpInside)

        let giu = UIStackView(arrangedSubviews: [tasto, dopoTasto])
        giu.axis = .vertical
        giu.spacing = 6

        [mezzo, giu].forEach { $0.translatesAutoresizingMaskIntoConstraints = false; addSubview($0) }
        let gd = safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            anello.widthAnchor.constraint(equalToConstant: 96), anello.heightAnchor.constraint(equalToConstant: 96),
            icona.centerXAnchor.constraint(equalTo: anello.centerXAnchor), icona.centerYAnchor.constraint(equalTo: anello.centerYAnchor),
            mezzo.centerXAnchor.constraint(equalTo: centerXAnchor),
            mezzo.centerYAnchor.constraint(equalTo: gd.centerYAnchor, constant: -40).conPriorita(.defaultHigh),
            mezzo.topAnchor.constraint(greaterThanOrEqualTo: gd.topAnchor, constant: 24),
            mezzo.widthAnchor.constraint(equalTo: giu.widthAnchor),
            giu.topAnchor.constraint(equalTo: mezzo.bottomAnchor, constant: 28),
            giu.bottomAnchor.constraint(lessThanOrEqualTo: gd.bottomAnchor, constant: -12),
            giu.centerXAnchor.constraint(equalTo: centerXAnchor),
            giu.widthAnchor.constraint(lessThanOrEqualToConstant: 400),
            giu.widthAnchor.constraint(equalTo: gd.widthAnchor, constant: -48).conPriorita(.defaultHigh),
            tasto.heightAnchor.constraint(greaterThanOrEqualToConstant: 54),
            dopoTasto.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
        ])
    }

    required init?(coder: NSCoder) { fatalError() }

    override func layoutSubviews() {
        super.layoutSubviews()
        sfondo.frame = bounds
    }
}
