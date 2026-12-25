import AVFoundation
import LiveKit
import SwiftUI

@MainActor final class TableCall: ObservableObject {
  let room = Room()
  @Published var placements: [String: VideoPlacement] = [:]
  @Published var hideVideos = false
  @Published var active = false
  @Published var joining = false
  @Published var microphone = false
  @Published var camera = false
  @Published var error: String?
  private var connection: Task<Void, Never>?
  @Published var changing = false
  @Published var needsSettings = false
  private var change: Task<Void, Never>?

  func connect(_ ticket: Ticket, video: Bool, audio: Bool) {
    guard !active, !joining else { return }
    joining = true
    needsSettings = false
    error = nil
    connection = Task {
      defer { if !Task.isCancelled { joining = false } }
      do {
        try await room.connect(url: ticket.url, token: ticket.token)
        if Task.isCancelled {
          await room.disconnect()
          return
        }
        active = true
        if video { await setDevice(video: true, enabled: true) }
        if audio { await setDevice(video: false, enabled: true) }
      } catch {
        if !Task.isCancelled { self.error = "Couldn’t join the call. Check your connection." }
      }
    }
  }
  private func setDevice(video: Bool, enabled: Bool) async {
    guard active, !Task.isCancelled else { return }
    let device = video ? "Camera" : "Microphone"
    let type: AVMediaType = video ? .video : .audio
    if enabled {
      let allowed = await AVCaptureDevice.requestAccess(for: type)
      guard active, !Task.isCancelled else { return }
      guard allowed else {
        needsSettings = true
        error = (error.map { $0 + " " } ?? "") + device + " access is off. Enable it in Settings."
        return
      }
    }
    do {
      if video {
        _ = try await room.localParticipant.setCamera(enabled: enabled)
        if enabled && !Task.isCancelled { hideVideos = false }
      } else {
        _ = try await room.localParticipant.setMicrophone(enabled: enabled)
      }
    } catch {
      guard active, !Task.isCancelled else { return }
      self.error = (self.error.map { $0 + " " } ?? "") + device + " didn’t switch. Try again."
    }
    guard active, !Task.isCancelled else { return }
    camera = room.localParticipant.isCameraEnabled()
    microphone = room.localParticipant.isMicrophoneEnabled()
  }

  func toggle(_ video: Bool) {
    guard active, !changing, !joining else { return }
    error = nil
    needsSettings = false
    changing = true
    change = Task {
      await setDevice(video: video, enabled: video ? !camera : !microphone)
      if !Task.isCancelled { changing = false }
    }
  }
  func leave() {
    change?.cancel()
    changing = false
    error = nil
    needsSettings = false
    connection?.cancel()
    connection = nil
    active = false
    placements = [:]
    hideVideos = false
    camera = false
    microphone = false
    joining = false
    Task { [room] in await room.disconnect() }
  }
}
struct CallSheet: View {
  @EnvironmentObject var arena: Arena
  @Environment(\.dismiss) var dismiss
  @ObservedObject var call: TableCall
  @State var waiting = false
  @State private var video = false
  @State private var audio = false
  @Environment(\.openURL) private var openURL
  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(spacing: 18) {
          if call.active {
            CallRoster(room: call.room)
            HStack {
              Button {
                call.toggle(false)
              } label: {
                Label(
                  call.microphone ? "Mute" : "Unmute",
                  systemImage: call.microphone ? "mic.fill" : "mic.slash.fill")
              }
              Button {
                call.toggle(true)
              } label: {
                Label(
                  call.camera ? "Stop video" : "Start video",
                  systemImage: call.camera ? "video.fill" : "video.slash.fill")
              }
            }.buttonStyle(.bordered).controlSize(.large).disabled(call.joining || call.changing)
            VStack(alignment: .leading, spacing: 8) {
              Text("Videos on the table").font(.headline)
              Text("Drag a video to move it. Drag its lower-right corner to resize, or tap for sizes. Hiding videos keeps your camera and microphone settings unchanged.")
                .font(.subheadline).foregroundStyle(.secondary)
              Toggle("Show videos", isOn: Binding(get: { !call.hideVideos }, set: { call.hideVideos = !$0 }))
              Button("Reset video positions and sizes") {
                call.placements = [:]
                call.hideVideos = false
              }.frame(minHeight: 44)
            }.padding().background(Color.felt.opacity(0.07), in: RoundedRectangle(cornerRadius: 16))
            Button("Return to table") { dismiss() }.buttonStyle(MainAction())
            Button("Leave call", role: .destructive) { call.leave() }.frame(minHeight: 44)
          } else {
            Text("Join the players at this table. Turn on your camera for video or just your microphone to talk. Leave both off to listen.")
              .frame(maxWidth: .infinity, alignment: .leading)
            if call.joining { ProgressView("Joining…") }
            VStack(spacing: 12) {
              Toggle(isOn: $video) {
                Label("Camera", systemImage: video ? "video.fill" : "video.slash.fill")
              }.accessibilityIdentifier("joinCamera").frame(minHeight: 48)
              Divider()
              Toggle(isOn: $audio) {
                Label("Microphone", systemImage: audio ? "mic.fill" : "mic.slash.fill")
              }.accessibilityIdentifier("joinMic").frame(minHeight: 48)
            }.font(.headline).disabled(waiting || call.joining)
            Text(video ? (audio ? "Others will see and hear you." : "Others will see you. Your mic will be off.") : (audio ? "Others will hear you. Your camera will be off." : "Your camera and microphone will stay off."))
              .font(.subheadline).foregroundStyle(.secondary)
            Button(waiting || call.joining ? "Joining…" : video ? "Join with video" : audio ? "Join with audio" : "Join to listen") {
              call.error = nil
              call.needsSettings = false
              waiting = true
              arena.ticket = nil
              arena.move("media:token", lock: false)
            }.buttonStyle(MainAction()).disabled(waiting || call.joining || !arena.connected)
          }
          if let error = call.error { Text(error).foregroundStyle(Color.ruby) }
          if call.needsSettings, let url = URL(string: UIApplication.openSettingsURLString) {
            Button("Open Settings") { openURL(url) }.buttonStyle(.bordered)
          }
        }.padding()
      }.navigationTitle("Video & audio").navigationBarTitleDisplayMode(.inline)
        .toolbar { Button(call.active ? "Table" : "Close") { dismiss() } }
    }.onChange(of: arena.ticket?.token) { _, _ in
      guard waiting, let ticket = arena.ticket else { return }
      waiting = false
      call.connect(ticket, video: video, audio: audio)
      video = false
      audio = false
      arena.ticket = nil
    }.task(id: waiting) {
      if waiting {
        try? await Task.sleep(for: .seconds(12))
        if !Task.isCancelled && waiting {
          waiting = false
          call.error = "Couldn’t reach the call. Try joining again."
        }
      }
    }
  }
}
struct CallRoster: View {
  @ObservedObject var room: Room
  var body: some View {
    if room.connectionState == .disconnected { Text("Call ended. Leave and join again.") }
    if room.connectionState == .reconnecting { ProgressView("Reconnecting…") }
    LazyVGrid(columns: [GridItem(.adaptive(minimum: 130))]) {
      CallPerson(person: room.localParticipant, local: true)
      ForEach(Array(room.remoteParticipants.values), id: \.identity) { person in
        CallPerson(person: person, local: false)
      }
    }
  }
}
struct CallPerson: View {
  @ObservedObject var person: LiveKit.Participant
  let local: Bool
  var body: some View {
    VStack {
      if person.isCameraEnabled(), let track = person.firstCameraVideoTrack {
        SwiftUIVideoView(track).frame(height: 130).clipShape(RoundedRectangle(cornerRadius: 12))
      } else {
        Image(systemName: person.isMicrophoneEnabled() ? "mic.fill" : "mic.slash.fill").font(.title)
          .frame(height: 62)
      }
      Text(local ? "You" : person.name ?? "Player").lineLimit(1)
    }.padding(8).frame(maxWidth: .infinity).background(
      Color.pine, in: RoundedRectangle(cornerRadius: 16)
    ).foregroundStyle(.white)
      .overlay {
        if person.isSpeaking {
          RoundedRectangle(cornerRadius: 16).stroke(Color.honey, lineWidth: 3)
        }
      }
  }
}

@MainActor final class Voice: ObservableObject {
  private var recorder: AVAudioRecorder?
  private var player: AVAudioPlayer?
  private var clock: Task<Void, Never>?
  @Published var seconds = 0
  @Published var recording = false
  @Published var audio: Data?
  @Published var playing = false
  @Published var issue: String?
  private var pending = false
  private let session = AVAudioSession.sharedInstance()
  func start() {
    guard !recording, !pending else { return }
    stopPlayback()
    issue = nil
    pending = true
    Task {
      let ok = await AVAudioApplication.requestRecordPermission()
      guard pending else { return }
      pending = false
      guard ok else {
        issue = "Enable the microphone for CardArena in Settings."
        return
      }
      do {
        try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
        try session.setActive(true)
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(
          UUID().uuidString + ".wav")
        let r = try AVAudioRecorder(
          url: url,
          settings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 12000.0,
            AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false,
            AVLinearPCMIsBigEndianKey: false,
          ])
        guard r.record(forDuration: 20) else { throw Problem("Couldn’t start recording.") }
        recorder = r
        seconds = 0
        recording = true
        clock = Task { [weak self] in
          for tick in 1...20 {
            try? await Task.sleep(for: .seconds(1))
            if Task.isCancelled { return }
            self?.seconds = tick
          }
          self?.finish()
        }
      } catch {
        issue = error.localizedDescription
        release()
      }
    }
  }
  func finish(discard: Bool = false) {
    pending = false
    guard let recorder else { return }
    clock?.cancel()
    recorder.stop()
    recording = false
    defer {
      try? FileManager.default.removeItem(at: recorder.url)
      self.recorder = nil
      release()
    }
    if !discard {
      do { audio = try VoiceFormat.raw(Data(contentsOf: recorder.url)) } catch {
        issue = error.localizedDescription
      }
    }
  }
  func play(_ pcm: Data) {
    guard !recording else { return }
    stopPlayback()
    do {
      try session.setCategory(.playback)
      try session.setActive(true)
      let p = try AVAudioPlayer(data: VoiceFormat.wav(pcm))
      guard p.play() else { throw Problem("Couldn’t play the voice note.") }
      player = p
      playing = true
      clock = Task { [weak self] in
        try? await Task.sleep(for: .seconds(p.duration + 0.1))
        if !Task.isCancelled { self?.stopPlayback() }
      }
    } catch {
      issue = error.localizedDescription
      release()
    }
  }
  func stopPlayback() {
    if let player {
      clock?.cancel()
      player.stop()
      self.player = nil
      playing = false
      release()
    }
  }
  func release() { try? session.setActive(false, options: .notifyOthersOnDeactivation) }
  func close() {
    finish(discard: true)
    stopPlayback()
    audio = nil
  }
}
struct Chat: View {
  @EnvironmentObject var arena: Arena
  @ObservedObject var call: TableCall
  @Environment(\.dismiss) var dismiss
  var onClose: (() -> Void)? = nil
  @StateObject private var voice = Voice()
  @State var text = ""
  @State var busy = false
  @State var hidden = Set<Int>()
  var body: some View {
    NavigationStack {
      VStack(spacing: 8) {
        if onClose == nil && arena.match?.mine == true {
          Button("Your turn · Return to table") { dismiss() }.buttonStyle(.borderedProminent)
            .controlSize(.large)
        }
        ScrollViewReader { proxy in
          ScrollView {
            LazyVStack(spacing: 12) {
              if arena.notes.isEmpty {
                Text("Say hello to the table.").foregroundStyle(.secondary).padding()
              }
              ForEach(arena.notes.filter { !hidden.contains($0.seatIndex) }) { note in
                bubble(note).id(note.id)
              }
            }.padding(.horizontal)
          }.onChange(of: arena.notes.last?.id, initial: true) { _, id in
            if let id { proxy.scrollTo(id, anchor: .bottom) }
          }
        }
        if !hidden.isEmpty { Button("Show muted players") { hidden = [] } }
        if let issue = voice.issue { Text(issue).foregroundStyle(Color.ruby) }
        if voice.playing { Button("Stop playback") { voice.stopPlayback() }.buttonStyle(.bordered) }
        if voice.recording {
          HStack {
            Button("Cancel", role: .destructive) { voice.finish(discard: true) }
            Button("Stop · \(voice.seconds)s") { voice.finish() }
          }.buttonStyle(.bordered).controlSize(.large)
        } else if let clip = voice.audio {
          HStack {
            Button("Delete", role: .destructive) {
              voice.stopPlayback()
              voice.audio = nil
            }
            Button("Listen") { voice.play(clip) }
            Button("Send note") { send("", clip) }
          }.buttonStyle(.bordered).controlSize(.large).disabled(busy)
        } else {
          composer
        }
      }.padding(.bottom, 10).navigationTitle("Table chat").navigationBarTitleDisplayMode(.inline)
        .toolbar {
          if onClose != nil {
            Menu {
              ForEach(["👏", "😂", "❤️", "👍", "😮", "🎉"], id: \.self) { emoji in
                Button(emoji) { send(emoji) }
              }
            } label: { Image(systemName: "face.smiling") }
            .accessibilityLabel("Send a reaction").disabled(busy || !arena.connected)
          }
          Button("Done") {
            if let onClose { onClose() } else { dismiss() }
          }
        }
    }.onAppear {
      arena.chatOpen = true
      arena.unread = 0
      if let game = arena.match { arena.loadChat(game.gameId) }
    }
    .onDisappear {
      arena.chatOpen = false
      voice.close()
    }
  }
  var composer: some View {
    VStack(spacing: 4) {
      if onClose == nil {
        HStack(spacing: 1) {
          ForEach(["👏", "😂", "❤️", "👍", "😮", "🎉"], id: \.self) { emoji in
            Button(emoji) { send(emoji) }.font(.title2).frame(maxWidth: .infinity, minHeight: 44)
          }
        }
      }
      HStack(spacing: 6) {
        Button {
          voice.start()
        } label: {
          Image(systemName: "mic.fill").frame(width: 44, height: 44)
        }.accessibilityLabel("Record voice note").disabled(call.active || call.joining)
        TextField("Message", text: $text, axis: .vertical).lineLimit(1...3).padding(10).background(
          Color(uiColor: .secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))
        Button {
          send(text)
        } label: {
          Image(systemName: "arrow.up.circle.fill").font(.title).frame(width: 44, height: 44)
        }.disabled(
          text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || text.utf16.count > 500
        ).accessibilityLabel("Send message")
      }
      if call.active { Text("Leave the call to record a voice note.").font(.footnote) }
    }.padding(.horizontal, 8).disabled(busy || !arena.connected)
  }
  func bubble(_ note: Note) -> some View {
    let own = note.seatIndex == arena.match?.mySeat
    return VStack(alignment: .leading, spacing: 5) {
      HStack {
        Text(own ? "You" : note.displayName).bold()
        Text(Date(timeIntervalSince1970: note.timestamp / 1000), style: .time)
      }.font(.caption)
      if let seconds = note.seconds {
        Button {
          arena.listen(note) { voice.play($0) }
        } label: {
          Label("Voice note · \(seconds)s", systemImage: "play.circle.fill").frame(minHeight: 44)
        }.disabled(voice.recording || call.active)
      } else {
        Text(note.text)
      }
    }.padding(12).background(
      own ? Color.honey.opacity(0.6) : Color(uiColor: .secondarySystemBackground),
      in: RoundedRectangle(cornerRadius: 15)
    ).frame(maxWidth: .infinity, alignment: own ? .trailing : .leading)
      .contextMenu {
        if !own { Button("Mute this player in chat") { hidden.insert(note.seatIndex) } }
      }
  }
  func send(_ value: String, _ clip: Data? = nil) {
    busy = true
    arena.sendNote(text: value, audio: clip) { sent in
      busy = false
      if sent {
        if value == text { text = "" }
        if clip != nil {
          voice.audio = nil
          voice.stopPlayback()
        }
      }
    }
  }
}
