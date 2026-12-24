"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog } from "../Dialog";
import { Feed, VideoDock, type VideoLayout } from "./VideoDock";
import type { MediaParticipant } from "@card-game/shared-types";
import type { MediaController } from "@/hooks/useMedia";

function Tile({
  person,
  pinned,
  isCurrentPlayer,
  onPin,
  attachVideo,
}: {
  person: MediaParticipant;
  pinned: boolean;
  isCurrentPlayer: boolean;
  onPin: () => void;
  attachVideo: MediaController["attachVideo"];
}) {
  const state =
    person.connection === "reconnecting"
      ? "Reconnecting"
      : person.connection === "disconnected"
        ? "Not connected"
        : person.mutedForMe
          ? "Silenced for you"
          : person.microphoneOn
            ? "Microphone on"
            : "Microphone off";
  return (
    <button
      type="button"
      className={`media-tile${pinned ? " pinned" : ""}${person.speaking ? " speaking" : ""}${isCurrentPlayer ? " their-turn" : ""}${person.mutedForMe ? " muted-for-me" : ""}`}
      aria-pressed={pinned}
      aria-label={`${person.displayName}${person.isLocal ? " (you)" : ""}. ${state}. ${pinned ? "Showing large. Select to shrink." : "Select to show large."}`}
      onClick={onPin}
    >
      {person.cameraOn ? (
        <Feed person={person} attach={attachVideo} />
      ) : (
        <span className="media-initial" aria-hidden>
          {person.displayName[0]}
        </span>
      )}
      <span className="media-tile-name">
        {person.isLocal ? "You" : person.displayName}
      </span>
      <span className="media-tile-state">
        {person.mutedForMe ? (
          <span aria-hidden title="Silenced for you">
            🚫
          </span>
        ) : person.microphoneOn ? (
          <span aria-hidden title="Microphone on">
            🎙
          </span>
        ) : (
          <span aria-hidden title="Microphone off">
            🔇
          </span>
        )}
        {person.connection !== "connected" && (
          <small>
            {person.connection === "reconnecting" ? "Reconnecting" : "Offline"}
          </small>
        )}
      </span>
    </button>
  );
}

export function MediaPanel({
  media,
  currentPlayerSeat,
  open,
  onOpenChange,
}: {
  media: MediaController;
  currentPlayerSeat: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [video, setVideo] = useState(false);
  const [audio, setAudio] = useState(false);
  const [pinned, setPinned] = useState<string | null>(null);
  const pinnedPerson = media.participants.find((p) => p.identity === pinned);
  const inCall =
    media.status === "connected" ||
    media.status === "connecting" ||
    media.status === "reconnecting";

  const trigger = useRef<HTMLButtonElement>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [layout, setLayout] = useState<VideoLayout>({});
  const [hidden, setHidden] = useState(false);
  const close = () => {
    setVideo(false);
    setAudio(false);
    onOpenChange(false);
  };
  useEffect(() => {
    setSlot(trigger.current?.closest(".ca-table, .game-page, .bg-table")?.querySelector<HTMLElement>("[data-video-slot]") ?? null);
  }, [inCall]);
  useEffect(() => {
    if (inCall) return;
    setLayout({});
    setHidden(false);
    setPinned(null);
  }, [inCall]);

  useEffect(() => {
    if (media.cameraOn) setHidden(false);
  }, [media.cameraOn]);

  if (media.status === "unavailable" && !media.error) return null;
  const warning = !!media.error || media.audioBlocked;
  const label = inCall ? "Video and audio call, camera " + (media.cameraOn ? "on" : "off") +
    ", microphone " + (media.microphoneOn ? "on" : "off") : "Video and audio call";
  return <>
    <button ref={trigger} type="button" className="vc-trigger" aria-haspopup="dialog"
      aria-label={label + (warning ? ", needs attention" : "")} aria-expanded={open}
      data-live={inCall} onClick={() => onOpenChange(true)}>
      <svg aria-hidden width="20" height="17" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <rect x="1" y="4" width="14" height="12" rx="3"/><path d="M15 8l7-4v12l-7-4Z"/>
        {inCall && !media.cameraOn && <path d="M3 1l16 18"/>}
      </svg>
      <span>{warning ? "Check" : media.cameraOn ? "Live" : inCall ? "Audio" : "Video"}</span>
    </button>
    {slot && inCall && !hidden && !open && createPortal(
      <VideoDock media={media} layout={layout}
        change={(id, next) => setLayout(old => ({ ...old, [id]: next }))} />, slot)}
    {open && createPortal(<Dialog open titleId="vc-title" onClose={close}>
      <section className="vc-sheet">
        <div className="vc-heading">
          <h2 id="vc-title">Video &amp; audio</h2>
          <button onClick={close}>{inCall ? "Back to table" : "Close"}</button>
        </div>
        <p className="media-status" role="status">
            {media.status === "connected"
              ? `${media.participants.length} in the call`
              : media.status === "connecting"
                ? "Joining the call…"
                : media.status === "reconnecting"
                  ? "Reconnecting to the call…"
                  : media.status === "unavailable"
                    ? "Calls are not available on this server"
                    : media.status === "failed"
                      ? "The call is not connected"
                      : "You are not in the call"}
          </p>
        <div className="media-body">
          {media.error && (
            <p className="notice media-error" role="alert">
              {media.error} You can keep playing.{" "}
              <button type="button" onClick={media.dismissError}>
                Dismiss
              </button>
            </p>
          )}
          {inCall ? (
            <>
              {media.audioBlocked && (
                <button
                  type="button"
                  className="button primary media-unblock"
                  onClick={media.startAudio}
                >
                  Turn on sound
                </button>
              )}
              <div className="media-tiles">
                {media.participants.map((person) => (
                  <Tile
                    key={person.identity}
                    person={person}
                    pinned={pinned === person.identity}
                    isCurrentPlayer={person.seatIndex === currentPlayerSeat}
                    onPin={() =>
                      setPinned((current) =>
                        current === person.identity ? null : person.identity,
                      )
                    }
                    attachVideo={media.attachVideo}
                  />
                ))}
                {media.participants.length === 0 && (
                  <p className="media-empty">
                    Nobody else has joined the call yet.
                  </p>
                )}
              </div>
              <div className="media-controls">
                <button
                  type="button"
                  className="button secondary"
                  aria-pressed={media.microphoneOn}
                  onClick={media.toggleMicrophone}
                >
                  {media.microphoneOn ? "Mute" : "Unmute"}
                </button>
                <button
                  type="button"
                  className="button secondary"
                  aria-pressed={media.cameraOn}
                  onClick={media.toggleCamera}
                >
                  {media.cameraOn ? "Stop video" : "Start video"}
                </button>
                {media.audioOutputs.length > 1 && (
                  <label className="media-output">
                    <span>Sound out</span>
                    <select
                      value={media.audioOutput}
                      onChange={(event) =>
                        media.selectAudioOutput(event.target.value)
                      }
                    >
                      <option value="">Default</option>
                      {media.audioOutputs.map((device) => (
                        <option key={device.deviceId} value={device.deviceId}>
                          {device.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button
                  type="button"
                  className="button secondary media-leave"
                  onClick={media.leave}
                >
                  Leave call
                </button>
              </div>
              {pinnedPerson && !pinnedPerson.isLocal && (
                <button
                  type="button"
                  className="button secondary media-mute-one"
                  aria-pressed={pinnedPerson.mutedForMe}
                  onClick={() => media.toggleMutedForMe(pinnedPerson.identity)}
                >
                  {pinnedPerson.mutedForMe
                    ? `Hear ${pinnedPerson.displayName} again`
                    : `Silence ${pinnedPerson.displayName} for me`}
                </button>
              )}
              <div className="vc-grid">
                <button onClick={() => setHidden(!hidden)}>{hidden ? "Show table videos" : "Hide table videos"}</button>
                <button onClick={() => { setLayout({}); setHidden(false); }}>Reset video layout</button>
              </div>
              <p>On the table, drag a video to move it or tap to resize it. Hiding videos keeps your camera and microphone settings unchanged.</p>
              <p className="media-note">Leaving the call keeps your seat at the table.</p>
            </>
          ) : (
            <div className="vc-join">
              <p>Join the players at this table. Leave both off to listen only.</p>
              <label className="vc-choice">
                <input type="checkbox" checked={video} onChange={e => setVideo(e.target.checked)} />
                Camera <strong aria-hidden>{video ? "On" : "Off"}</strong>
              </label>
              <label className="vc-choice">
                <input type="checkbox" checked={audio} onChange={e => setAudio(e.target.checked)} />
                Microphone <strong aria-hidden>{audio ? "On" : "Off"}</strong>
              </label>
              <p>{video ? audio ? "Players will see and hear you." : "Players will see you. Your microphone will be off." : audio ? "Players will hear you. Your camera will be off." : "Players won’t see or hear you."}</p>
              <button
                type="button"
                className="button primary"
                disabled={media.status === "unavailable"}
                onClick={() => {
                  media.join({ camera: video, microphone: audio });
                  setVideo(false);
                  setAudio(false);
                }}
              >
                {video ? "Join with video" : audio ? "Join with audio" : "Join to listen"}
              </button>
            </div>
          )}
        </div>
      </section>
    </Dialog>, document.body)}
  </>;
}
