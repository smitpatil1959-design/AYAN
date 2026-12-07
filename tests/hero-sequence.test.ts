import test from "node:test";
import assert from "node:assert/strict";
import {
  createHeroSequence,
  type HeroSequenceClip,
} from "../src/lib/heroSequence";
import { heroFilmClips } from "../src/lib/heroFilm";

class Media extends EventTarget {
  src = "primary.mp4";
  currentTime = 0;
  readyState = 4;
  paused = true;
  muted = false;
  defaultMuted = false;
  preload = "metadata";
  playbackRate = 1;
  defaultPlaybackRate = 1;
  loads = 0;
  rejection: string | null = null;
  gate: Promise<void> | null = null;
  play() {
    if (this.rejection)
      return Promise.reject(new DOMException("fixture", this.rejection));
    this.paused = false;
    return this.gate ?? Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
  load() {
    this.loads++;
  }
  tick(time: number) {
    this.currentTime = time;
    this.dispatchEvent(new Event("timeupdate"));
  }
}

const clips: HeroSequenceClip[] = [
  { start: 0, seconds: 20, sources: ["first.mp4", "first.webm"] },
  { start: 0, seconds: 14, sources: ["second.mp4"] },
  { start: 1, seconds: 26, sources: ["third.mp4"] },
];
const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};
function fixture(sequenceClips: readonly HeroSequenceClip[] = clips) {
  const videos = sequenceClips.map(() => new Media());
  const active: number[] = [],
    playing: boolean[] = [],
    failed: boolean[] = [];
  const player = createHeroSequence(
    videos,
    sequenceClips,
    {
      active(index) {
        active.push(index);
      },
      playing(value) {
        playing.push(value);
      },
      ready() {},
      failed(value) {
        failed.push(value);
      },
    },
    0,
  );
  return { videos, player, active, playing, failed };
}

test("the EV charging story applies 1.5x to every shot, wraps correctly and preserves speed after resume and metadata reload", async () => {
  const sequence = heroFilmClips("hd");
  const f = fixture(sequence);
  try {
    f.player.play();
    await settle();
    for (const [index, clip] of sequence.entries()) {
      assert.equal(f.active.at(-1), index);
      assert.equal(f.videos[index].playbackRate, 1.5);
      assert.equal(f.videos[index].defaultPlaybackRate, 1.5);
      f.videos[index].tick(clip.start + clip.seconds - 0.01);
      await settle();
      assert.equal(f.active.at(-1), index);
      f.videos[index].tick(clip.start + clip.seconds);
      await settle();
    }
    assert.deepEqual(f.active, [0, 1, 2, 3, 4, 5, 6, 0]);
    f.videos[0].tick(3);
    f.player.pause();
    f.videos[0].playbackRate = 1;
    f.player.play();
    await settle();
    assert.equal(f.videos[0].currentTime, 3);
    assert.equal(f.videos[0].playbackRate, 1.5);
    f.videos[0].playbackRate = 1;
    f.videos[0].dispatchEvent(new Event("loadedmetadata"));
    assert.equal(f.videos[0].playbackRate, 1.5);
  } finally {
    f.player.destroy();
  }
});

test("plays three separate clips on a 20 + 14 + 26 second timeline and returns to the beginning", async () => {
  const f = fixture();
  try {
    f.player.play();
    await settle();
    f.videos[0].tick(19.9);
    await settle();
    assert.deepEqual(f.active, [0]);
    f.videos[0].tick(20);
    await settle();
    assert.deepEqual(f.active, [0, 1]);
    f.videos[1].tick(14);
    await settle();
    assert.equal(f.videos[2].currentTime, 1);
    f.videos[2].tick(26.9);
    await settle();
    assert.deepEqual(f.active, [0, 1, 2]);
    f.videos[2].tick(27);
    await settle();
    assert.deepEqual(f.active, [0, 1, 2, 0]);
    assert.equal(f.videos[0].currentTime, 0);
    assert.ok(f.videos.every((video) => video.muted && video.defaultMuted));
  } finally {
    f.player.destroy();
  }
});

test("manual pause stops all layers, and resume preserves the active clip position", async () => {
  const f = fixture();
  try {
    f.player.play();
    await settle();
    f.videos[0].tick(7);
    f.player.pause();
    assert.ok(f.videos.every((video) => video.paused));
    f.videos[0].tick(20);
    await settle();
    assert.deepEqual(f.active, [0]);
    f.videos[0].currentTime = 7;
    f.player.play();
    await settle();
    assert.equal(f.videos[0].currentTime, 7);
    assert.equal(f.videos[0].paused, false);
  } finally {
    f.player.destroy();
  }
});

test("a cancelled pending transition cannot reactivate playback after pause", async () => {
  const f = fixture();
  try {
    f.player.play();
    await settle();
    let resolve!: () => void;
    f.videos[1].gate = new Promise<void>((done) => {
      resolve = done;
    });
    f.videos[0].tick(20);
    f.player.pause();
    resolve();
    await settle();
    assert.deepEqual(f.active, [0]);
    assert.ok(f.videos.every((video) => video.paused));
    assert.equal(f.playing.at(-1), false);
  } finally {
    f.player.destroy();
  }
});

test("media errors try a real fallback and exhausted sources leave a recoverable retry state", async () => {
  const f = fixture();
  try {
    f.player.play();
    await settle();
    f.videos[0].dispatchEvent(new Event("error"));
    await settle();
    assert.equal(f.videos[0].src, "first.webm");
    f.videos[0].dispatchEvent(new Event("error"));
    await settle();
    assert.equal(f.failed.at(-1), true);
    assert.ok(f.videos.every((video) => video.paused));
    f.player.retry();
    await settle();
    assert.equal(f.videos[0].src, "first.mp4");
    assert.equal(f.failed.at(-1), false);
    assert.equal(f.videos[0].paused, false);
  } finally {
    f.player.destroy();
  }
});

test("autoplay rejection allows a later user gesture without marking a valid clip as corrupt", async () => {
  const f = fixture();
  try {
    f.videos[0].rejection = "NotAllowedError";
    f.player.play();
    await settle();
    assert.equal(f.playing.at(-1), false);
    assert.ok(!f.failed.includes(true));
    assert.equal(f.videos[0].loads, 0);
    f.videos[0].rejection = null;
    f.player.play();
    await settle();
    assert.deepEqual(f.active, [0]);
    assert.equal(f.playing.at(-1), true);
  } finally {
    f.player.destroy();
  }
});

test("native end and disposal cannot strand the sequence or leave old event listeners running", async () => {
  const f = fixture();
  f.player.play();
  await settle();
  f.videos[0].dispatchEvent(new Event("ended"));
  await settle();
  assert.deepEqual(f.active, [0, 1]);
  f.player.destroy();
  f.videos[1].tick(14);
  await settle();
  assert.deepEqual(f.active, [0, 1]);
  assert.ok(f.videos.every((video) => video.paused));
});
