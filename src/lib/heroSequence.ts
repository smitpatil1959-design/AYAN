export interface HeroSequenceClip {
  start: number;
  seconds: number;
  playbackRate?: number;
  sources: readonly string[];
}

export interface HeroSequenceMedia extends EventTarget {
  src: string;
  currentTime: number;
  readyState: number;
  paused: boolean;
  muted: boolean;
  defaultMuted: boolean;
  preload: string;
  playbackRate: number;
  defaultPlaybackRate: number;
  play(): Promise<void>;
  pause(): void;
  load(): void;
}

export interface HeroSequenceEvents {
  active(index: number): void;
  playing(value: boolean): void;
  ready(index: number, value: boolean): void;
  failed(value: boolean): void;
}

/** Sequence real media timelines, rather than repeating one short clip. */
export function createHeroSequence(
  media: readonly HeroSequenceMedia[],
  clips: readonly HeroSequenceClip[],
  events: HeroSequenceEvents,
  fadeMs = 350,
) {
  if (
    !clips.length ||
    media.length !== clips.length ||
    clips.some(
      (clip) =>
        !clip.sources.length ||
        clip.seconds <= 0 ||
        !Number.isFinite(clip.playbackRate ?? 1) ||
        (clip.playbackRate ?? 1) <= 0,
    )
  )
    throw Error(
      "Each film clip needs a player, a source and a positive duration.",
    );
  let active = 0;
  let pending: number | null = null;
  let wanted = false;
  let disposed = false;
  let revision = 0;
  const sourceIndexes = clips.map(() => 0);
  const exhausted = clips.map(() => false);
  const releases = new Set<ReturnType<typeof setTimeout>>();
  const cleanup: (() => void)[] = [];

  function seek(index: number) {
    media[index].defaultPlaybackRate = clips[index].playbackRate ?? 1;
    media[index].playbackRate = clips[index].playbackRate ?? 1;
    if (!media[index].readyState) return;
    try {
      media[index].currentTime = clips[index].start;
    } catch {
      /* Metadata will retry. */
    }
  }

  function halt(notify = true) {
    wanted = false;
    revision++;
    pending = null;
    releases.forEach(clearTimeout);
    releases.clear();
    media.forEach((element) => element.pause());
    if (notify) events.playing(false);
  }

  function fail(index: number) {
    if (disposed) return;
    events.ready(index, false);
    const next = sourceIndexes[index] + 1;
    if (next < clips[index].sources.length) {
      sourceIndexes[index] = next;
      media[index].src = clips[index].sources[next];
      media[index].load();
      if (wanted && (index === active || pending === index)) {
        pending = null;
        void begin(index);
      }
    } else {
      exhausted[index] = true;
      if (index === active || pending === index) {
        halt();
        events.failed(true);
      }
    }
  }

  async function begin(index: number) {
    if (disposed || !wanted || pending !== null) return;
    if (exhausted[index]) {
      halt();
      events.failed(true);
      return;
    }
    const currentRevision = ++revision;
    pending = index;
    const element = media[index];
    element.defaultPlaybackRate = clips[index].playbackRate ?? 1;
    element.playbackRate = clips[index].playbackRate ?? 1;
    if (
      index !== active ||
      element.currentTime < clips[index].start ||
      element.currentTime >= clips[index].start + clips[index].seconds
    )
      seek(index);
    element.preload = "auto";
    element.defaultMuted = true;
    element.muted = true;
    try {
      await element.play();
      if (disposed || !wanted || currentRevision !== revision) return;
      const previous = active;
      active = index;
      pending = null;
      events.active(index);
      events.ready(index, true);
      events.playing(!element.paused);
      events.failed(false);
      media[(index + 1) % media.length].preload = "auto";
      if (previous !== index) {
        const timer = setTimeout(() => {
          releases.delete(timer);
          if (!disposed && active !== previous) media[previous].pause();
        }, fadeMs);
        releases.add(timer);
      }
    } catch (problem) {
      if (disposed || currentRevision !== revision) return;
      pending = null;
      const name =
        problem && typeof problem === "object" && "name" in problem
          ? problem.name
          : "";
      if (name === "NotSupportedError") fail(index);
      else if (name !== "AbortError") events.playing(false);
    }
  }

  media.forEach((element, index) => {
    const on = (name: string, handler: EventListener) => {
      element.addEventListener(name, handler);
      cleanup.push(() => element.removeEventListener(name, handler));
    };
    on("loadedmetadata", () => seek(index));
    on("loadeddata", () => events.ready(index, true));
    on("canplay", () => {
      if (wanted && index === active) void begin(index);
    });
    on("playing", () => {
      if (wanted && index === active) events.playing(true);
    });
    on("pause", () => {
      if (index === active) events.playing(false);
    });
    on("error", () => fail(index));
    const advance = () => {
      if (wanted && index === active) void begin((active + 1) % media.length);
    };
    on("ended", advance);
    on("timeupdate", () => {
      if (element.currentTime >= clips[index].start + clips[index].seconds)
        advance();
    });
  });

  return {
    play() {
      if (disposed) return;
      wanted = true;
      const atEnd =
        media[active].currentTime >=
        clips[active].start + clips[active].seconds;
      void begin(atEnd ? (active + 1) % clips.length : active);
    },
    pause() {
      if (!disposed) halt();
    },
    retry() {
      if (disposed) return;
      halt();
      active = 0;
      clips.forEach((clip, index) => {
        sourceIndexes[index] = 0;
        exhausted[index] = false;
        media[index].src = clip.sources[0];
        events.ready(index, false);
        media[index].load();
      });
      events.active(0);
      events.failed(false);
      wanted = true;
      void begin(0);
    },
    destroy() {
      if (disposed) return;
      cleanup.forEach((remove) => remove());
      disposed = true;
      halt(false);
    },
  };
}
