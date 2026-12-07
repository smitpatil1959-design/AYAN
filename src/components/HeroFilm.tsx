import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCw } from "lucide-react";
import {
  HERO_FILM_SECONDS,
  HERO_FILM_POSTER,
  HERO_FILM_TRANSITION_MS,
  heroFilmClips,
  heroFilmQuality,
} from "../lib/heroFilm";
import { createHeroSequence } from "../lib/heroSequence";
import "./HeroFilm.css";

type Connection = EventTarget & {
  saveData?: boolean;
  downlink?: number;
  effectiveType?: string;
};

function automaticPlayback() {
  if (typeof window === "undefined") return true;
  const connection = (navigator as Navigator & { connection?: Connection })
    .connection;
  return (
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !connection?.saveData
  );
}

/** Seven fast, widescreen EV shots, from vehicle design to the road ahead. */
export function HeroFilm() {
  const videos = useRef<(HTMLVideoElement | null)[]>([]);
  const sequence = useRef<ReturnType<typeof createHeroSequence> | null>(null);
  const [automatic, setAutomatic] = useState(automaticPlayback);
  const [requested, setRequested] = useState<boolean | null>(null);
  const [foreground, setForeground] = useState(
    () => typeof document === "undefined" || !document.hidden,
  );
  const clips = useMemo(() => {
    const connection =
      typeof navigator === "undefined"
        ? undefined
        : (navigator as Navigator & { connection?: Connection }).connection;
    const quality =
      typeof window === "undefined"
        ? "hd"
        : heroFilmQuality({
            width: window.innerWidth,
            pixelRatio: window.devicePixelRatio || 1,
            saveData: connection?.saveData,
            downlink: connection?.downlink,
            effectiveType: connection?.effectiveType,
          });
    return heroFilmClips(quality);
  }, []);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState<boolean[]>(() => clips.map(() => false));
  const [failed, setFailed] = useState(false);
  const shouldPlay = (requested ?? automatic) && foreground;

  useEffect(() => {
    const elements = videos.current.filter(
      (video): video is HTMLVideoElement => video !== null,
    );
    if (elements.length !== clips.length) return;
    const player = createHeroSequence(
      elements,
      clips,
      {
        active: setActive,
        playing: setPlaying,
        ready(index, value) {
          setReady((previous) =>
            previous.map((state, i) => (i === index ? value : state)),
          );
        },
        failed: setFailed,
      },
      HERO_FILM_TRANSITION_MS,
    );
    sequence.current = player;
    return () => {
      sequence.current = null;
      player.destroy();
    };
  }, [clips]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const connection = (navigator as Navigator & { connection?: Connection })
      .connection;
    const preferences = () => setAutomatic(automaticPlayback());
    const visibility = () => setForeground(!document.hidden);
    reduced.addEventListener("change", preferences);
    connection?.addEventListener("change", preferences);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pageshow", visibility);
    return () => {
      reduced.removeEventListener("change", preferences);
      connection?.removeEventListener("change", preferences);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pageshow", visibility);
    };
  }, []);

  useEffect(() => {
    if (shouldPlay && !failed) sequence.current?.play();
    else sequence.current?.pause();
  }, [shouldPlay, failed]);

  function toggle() {
    if (playing) {
      setRequested(false);
      sequence.current?.pause();
    } else {
      setRequested(true);
      if (failed) sequence.current?.retry();
      else sequence.current?.play();
    }
  }

  return (
    <div
      className="hero-film"
      data-cycle-seconds={HERO_FILM_SECONDS}
      data-clip-count={clips.length}
    >
      <img
        className="hero-film-poster"
        src={HERO_FILM_POSTER}
        alt="Electric car ready for the road ahead"
        onError={(event) => {
          event.currentTarget.style.visibility = "hidden";
        }}
        width={1600}
        height={900}
        fetchPriority="high"
      />
      {clips.map((clip, index) => (
        <video
          key={clip.id}
          ref={(element) => {
            videos.current[index] = element;
          }}
          src={clip.sources[0]}
          data-clip={clip.id}
          data-chapter={clip.chapter}
          data-active={index === active}
          className={`hero-film-video${ready[index] && index === active ? " is-ready" : ""}`}
          autoPlay={index === active && shouldPlay && !failed}
          muted
          playsInline
          preload={
            automatic || requested === true
              ? index === active
                ? "auto"
                : "none"
              : "none"
          }
          disablePictureInPicture
          aria-hidden="true"
          tabIndex={-1}
        />
      ))}
      <button
        className={`hero-film-toggle${playing ? " hero-film-toggle--quiet" : ""}`}
        type="button"
        onClick={toggle}
        aria-label={
          playing
            ? "Pause background video"
            : failed
              ? "Retry background video"
              : "Play background video"
        }
      >
        {playing ? (
          <Pause size={13} aria-hidden="true" />
        ) : failed ? (
          <RotateCw size={13} aria-hidden="true" />
        ) : (
          <Play size={13} aria-hidden="true" />
        )}
        <span>
          {playing
            ? "Pause film"
            : failed
              ? "Retry film"
              : "Play film"}
        </span>
      </button>
    </div>
  );
}
