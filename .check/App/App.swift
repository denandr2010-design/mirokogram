import SwiftUI
import WebKit

@main struct HostApp: App {
    var body: some Scene { WindowGroup { Page().ignoresSafeArea().ignoresSafeArea(.keyboard) } }
}

struct Page: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        let view = WKWebView(frame: .zero, configuration: configuration)
        view.isInspectable = true
        view.allowsBackForwardNavigationGestures = true
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.load(URLRequest(url: URL(string: "http://localhost:8000/index.html")!))
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
