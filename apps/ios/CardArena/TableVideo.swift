import SwiftUI
import LiveKit

/// Only the central felt is a drop target. The hand and action row are
/// siblings, so even a maximized video stays clear of them.
struct VideoFelt<Content: View>: View {
  @ObservedObject var call: TableCall
  @ObservedObject var room: Room
  let compact: Bool
  let choosing: Bool
  let content: Content
  @State private var page = 0
  @State private var front: String?

  private var cameras: [LiveKit.Participant] {
    guard call.active && !call.hideVideos else { return [] }
    var result: [LiveKit.Participant] = []
    if call.camera { result.append(room.localParticipant) }
    for person in room.remoteParticipants.values.sorted(by: { key($0) < key($1) }) {
      if person.isCameraEnabled() && person.firstCameraVideoTrack != nil { result.append(person) }
    }
    return result
  }

  private func key(_ person: LiveKit.Participant) -> String {
    person === room.localParticipant ? "local" : String(describing: person.identity)
  }

  var body: some View {
    let people = cameras
    let height: CGFloat = compact ? 60 : 88
    VStack(spacing: 0) {
      if !people.isEmpty { Color.clear.frame(height: height + 5).allowsHitTesting(false) }
      content
    }.frame(maxWidth: .infinity).overlay {
      if !people.isEmpty {
        GeometryReader { box in
          let slots = max(2, Int(box.size.width / 88))
          let paging = people.count > slots
          let capacity = paging ? max(1, Int((box.size.width - 48) / 88)) : slots
          let pages = (people.count + capacity - 1) / capacity
          let index = min(page, pages - 1)
          let group = Array(people.dropFirst(index * capacity).prefix(capacity))
          let available = box.size.width - (paging ? 48 : 0)
          let step = min(compact ? 94 : 124, available / CGFloat(group.count))
          let start = (available - step * CGFloat(group.count)) / 2
          ForEach(Array(group.enumerated()), id: \.element.identity) { item in
            let id = key(item.element)
            let slot = CGRect(x: start + CGFloat(item.offset) * step + 2, y: 0,
                              width: step - 4, height: height)
            VideoFace(person: item.element, local: item.element === room.localParticipant,
                      area: CGSize(width: max(0, available), height: choosing && call.placements[id]?.size != .maximum ? height : box.size.height),
                      slot: slot, placement: Binding(
                        get: { call.placements[id] ?? VideoPlacement() },
                        set: { call.placements[id] = $0 }),
                      focus: { front = id })
              .zIndex(front == id ? 2 : 0)
          }
          if paging {
            Button { page = (index + 1) % pages; front = nil } label: {
              VStack(spacing: 2) {
                Image(systemName: "chevron.right")
                Text("\(index + 1)/\(pages)").font(.caption.bold())
              }.frame(width: 44, height: height)
                .background(Color.black.opacity(0.35), in: RoundedRectangle(cornerRadius: 12))
            }.accessibilityLabel("Next videos, page \(index + 1) of \(pages)")
              .position(x: box.size.width - 22, y: height / 2)
              .zIndex(1)
          }
        }
      }
    }
    .onChange(of: people.map(key)) { _, ids in
      page = 0
      if let front, !ids.contains(front) { self.front = nil }
    }
  }
}

private struct VideoFace: View {
  @ObservedObject var person: LiveKit.Participant
  let local: Bool
  let area: CGSize
  let slot: CGRect
  @Binding var placement: VideoPlacement
  let focus: () -> Void
  @GestureState private var translation = CGSize.zero
  @GestureState private var resizing = false
  @State private var resizeStart: CGRect?
  @State private var options = false

  var body: some View {
    let name = local ? "You" : person.name ?? "Player"
    let frame = placement.rect(in: area, slot: slot, drag: translation)
    let mini = placement.size == .minimized
    let full = placement.size == .maximum
    ZStack(alignment: .bottom) {
      Color.black.opacity(0.72)
      if !mini {
        if let track = person.firstCameraVideoTrack {
          SwiftUIVideoView(track).allowsHitTesting(false)
        } else { ProgressView().tint(.white) }
      }
      HStack(spacing: 3) {
        Text(name).font(.caption.bold()).lineLimit(1).minimumScaleFactor(0.8)
        Spacer(minLength: 0)
        if !mini && !full { Color.clear.frame(width: 16, height: 16) } else {
        Image(systemName: mini ? "plus" : full ? "arrow.down.right.and.arrow.up.left" : "ellipsis")
          .font(.caption.bold())
        }
      }.padding(.horizontal, 7).frame(minHeight: mini ? 44 : 23)
        .background(.black.opacity(0.68))
    }
    .frame(width: frame.width, height: frame.height)
    .clipShape(RoundedRectangle(cornerRadius: 12))
    .overlay { RoundedRectangle(cornerRadius: 12).stroke(person.isSpeaking ? Color.honey : .white.opacity(0.5), lineWidth: 2) }
    .contentShape(Rectangle())
    .onTapGesture {
      focus()
      if mini || full { placement.size = .regular } else { options = true }
    }
    .highPriorityGesture(DragGesture(minimumDistance: 6, coordinateSpace: .global)
      .updating($translation) { value, state, _ in state = value.translation }
      .onChanged { _ in focus() }
      .onEnded { value in
        if !full { placement.move(value.translation, in: area, slot: slot) }
      })
    .overlay(alignment: .bottomTrailing) {
      if !mini && !full {
        Image(systemName: "arrow.up.left.and.arrow.down.right")
          .font(.system(size: 14, weight: .bold))
          .foregroundStyle(.white)
          .padding(6)
          .frame(width: 44, height: 44, alignment: .bottomTrailing)
          .contentShape(Rectangle())
          .gesture(DragGesture(minimumDistance: 2, coordinateSpace: .global)
            .updating($resizing) { _, active, _ in active = true }
            .onChanged { value in
              if resizeStart == nil { resizeStart = frame; focus() }
              placement = placement.resized(from: resizeStart ?? frame, by: value.translation, in: area)
            })
          .onTapGesture { focus(); options = true }
      }
    }
    .onChange(of: resizing) { _, active in if !active { resizeStart = nil } }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(name) video")
    .accessibilityAddTraits(.isButton)
    .accessibilityAction { focus(); options = true }
    .accessibilityHint("Choose size or placement")
    .confirmationDialog("\(name) · Video on your screen", isPresented: $options, titleVisibility: .visible) {
      Button("Minimize") { placement.size = .minimized }
      Button("Small") { placement.custom = nil; placement.size = .small }
      Button("Regular") { placement.custom = nil; placement.size = .regular }
      Button("Large") { placement.custom = nil; placement.size = .large }
      Button("Maximize") { placement.size = .maximum }
      Button("Move left") { placement.location = CGPoint(x: 0, y: 0) }
      Button("Move right") { placement.location = CGPoint(x: 1, y: 0) }
      Button("Return to row") { placement = VideoPlacement() }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text("Drag the corner to resize or the video to move. Tap a minimized or maximized video to restore it. Minimizing keeps the camera on.")
    }
    .position(x: frame.midX, y: frame.midY)
  }
}
