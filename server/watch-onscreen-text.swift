import Foundation
import Vision

struct TextHit: Encodable {
    let frame: Int
    let text: String
}

let folder = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
let images = try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
    .filter { $0.pathExtension == "jpg" }
    .sorted { $0.lastPathComponent < $1.lastPathComponent }
let encoder = JSONEncoder()
var processed = 0

for image in images {
    guard let frame = Int(image.deletingPathExtension().lastPathComponent) else { continue }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["en-US"]
    request.usesLanguageCorrection = false
    request.regionOfInterest = CGRect(x: 0.04, y: 0.17, width: 0.92, height: 0.62)
    do {
        try VNImageRequestHandler(url: image).perform([request])
        processed += 1
    } catch {
        continue
    }
    let text = (request.results ?? []).compactMap { observation -> String? in
        guard let candidate = observation.topCandidates(1).first, candidate.confidence >= 0.40 else { return nil }
        return candidate.string
    }.joined(separator: " / ")
    if !text.isEmpty {
        let hit = TextHit(frame: frame, text: text)
        print(String(decoding: try encoder.encode(hit), as: UTF8.self))
    }
}

if processed == 0 {
    fputs("No frames were readable by Vision.\n", stderr)
    exit(1)
}
