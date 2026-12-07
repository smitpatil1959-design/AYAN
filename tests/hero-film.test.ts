import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  heroFilmQuality,
  heroFilmClips,
  HERO_FILM_SECONDS,
  HERO_FILM_PLAYBACK_RATE,
} from "../src/lib/heroFilm";

test("4K is selected for large displays with enough bandwidth, while ordinary screens use HD", () => {
  assert.equal(
    heroFilmQuality({ width: 3840, pixelRatio: 1, downlink: 10 }),
    "4k",
  );
  assert.equal(
    heroFilmQuality({ width: 1600, pixelRatio: 2, downlink: 10 }),
    "4k",
  );
  assert.equal(
    heroFilmQuality({ width: 1920, pixelRatio: 1, downlink: 10 }),
    "hd",
  );
  assert.equal(
    heroFilmQuality({ width: 3840, pixelRatio: 1, downlink: 2 }),
    "hd",
  );
});

test("mobile, metered and slow connections avoid the 4K download", () => {
  assert.equal(heroFilmQuality({ width: 390, pixelRatio: 3 }), "mobile");
  assert.equal(
    heroFilmQuality({ width: 3840, pixelRatio: 1, saveData: true }),
    "mobile",
  );
  assert.equal(
    heroFilmQuality({ width: 3840, pixelRatio: 1, effectiveType: "3g" }),
    "mobile",
  );
});

test("seven entirely new widescreen EV shots replace the rejected film in a faster 20 second edit", () => {
  for (const quality of ["4k", "hd", "mobile"] as const) {
    const clips = heroFilmClips(quality);
    assert.equal(clips.length, 7);
    assert.equal(new Set(clips.map((clip) => clip.id)).size, 7);
    assert.equal(new Set(clips.map((clip) => clip.page)).size, 7);
    assert.deepEqual(
      clips.map((clip) => clip.chapter),
      ["exterior", "drive", "hub", "connect", "charge", "detail", "journey"],
    );
    assert.ok(clips[0].page.endsWith("34194673/"));
    assert.ok(clips.every((clip) => clip.credit !== "Gustavo Fring"));
    assert.ok(
      !JSON.stringify(clips).match(
        /4818164|4817952|4818229|4818168|4818167|4818262|37588594|40686504|40412888|27421711|27421705|mountain-road|sunset-drive/,
      ),
    );
    assert.equal(
      clips.reduce(
        (seconds, clip) => seconds + clip.seconds / clip.playbackRate,
        0,
      ),
      HERO_FILM_SECONDS,
    );
    assert.equal(HERO_FILM_SECONDS, 20);
    assert.equal(HERO_FILM_PLAYBACK_RATE, 1.5);
    for (const clip of clips) {
      assert.equal(clip.playbackRate, 1.5);
      assert.ok(clip.seconds / clip.playbackRate <= 4);
      for (const source of clip.sources) {
        if (source.startsWith("/"))
          assert.ok(
            existsSync("public" + source),
            "Missing local clip: " + source,
          );
        else {
          const url = new URL(source);
          assert.equal(url.protocol, "https:");
          assert.equal(url.hostname, "videos.pexels.com");
          assert.ok(!url.search && !url.username && !url.password);
        }
        assert.ok(
          !source.includes("ayan-electric-"),
          "Never reference an interrupted export",
        );
      }
    }
  }
});
