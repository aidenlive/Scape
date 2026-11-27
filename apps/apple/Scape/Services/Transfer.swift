import CoreTransferable
import Foundation
import UniformTypeIdentifiers

/// Audio dropped onto Scape (iPad drag and drop): copied to a temporary file to import.
struct AudioFileTransfer: Transferable {
    let url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(importedContentType: .audio) { received in
            let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            let dest = dir.appending(path: received.file.lastPathComponent)
            try FileManager.default.copyItem(at: received.file, to: dest)
            return AudioFileTransfer(url: dest)
        }
    }
}
