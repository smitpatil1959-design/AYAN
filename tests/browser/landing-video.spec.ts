import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { heroFilmClips, HERO_FILM_SECONDS } from "../../src/lib/heroFilm";

// Interaction fixtures never contact the public media CDN. Real CDN playback
// is checked separately; all trims fit this local transport fixture.
test.beforeEach(async ({ page }) => {
  await page.route("https://images.pexels.com/**", (route) =>
    route.fulfill({
      path: resolve("public/images/ev-charging-poster.jpg"),
      contentType: "image/jpeg",
    }),
  );
  await page.route("https://videos.pexels.com/**", (route) =>
    route.fulfill({
      path: resolve("public/videos/ev-charging-1080.mp4"),
      contentType: "video/mp4",
    }),
  );
});

async function expectMovingVideo(page: import("@playwright/test").Page) {
  const film = page.locator('.hero-film-video[data-active="true"]');
  await expect
    .poll(
      () =>
        film.evaluate((node) => {
          const video = node as HTMLVideoElement;
          return (
            !video.paused && video.currentTime > 0.2 && video.videoWidth > 0
          );
        }),
      { timeout: 15000 },
    )
    .toBe(true);
  const before = await film.evaluate(
    (node) => (node as HTMLVideoElement).currentTime,
  );
  await expect
    .poll(() => film.evaluate((node) => (node as HTMLVideoElement).currentTime))
    .toBeGreaterThan(before + 0.2);
  return film;
}

test("landing video actually advances frames automatically and can pause/resume", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const film = await expectMovingVideo(page);
  expect(
    await film.evaluate((node) => {
      const video = node as HTMLVideoElement;
      return (
        video.muted &&
        !video.loop &&
        video.playsInline &&
        video.playbackRate === 1.5
      );
    }),
  ).toBe(true);
  const pause = page.getByRole("button", {
    name: "Pause background video",
    exact: true,
  });
  await expect(pause).toHaveCSS("opacity", "0");
  await pause.focus();
  await pause.press("Enter");
  await expect
    .poll(() => film.evaluate((node) => (node as HTMLVideoElement).paused))
    .toBe(true);
  await page
    .getByRole("button", { name: "Play background video", exact: true })
    .click();
  await expectMovingVideo(page);
});

test("Save Data keeps the seven-shot film paused until explicitly played", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        saveData: true,
        effectiveType: "4g",
        downlink: 10,
      }),
    });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const first = page.locator('[data-clip="ev-exterior"]');
  await expect(first).not.toHaveAttribute("autoplay");
  await expect(first).toHaveAttribute("preload", "none");
  expect(
    await first.evaluate((node) => (node as HTMLVideoElement).paused),
  ).toBe(true);
  await page
    .getByRole("button", { name: "Play background video", exact: true })
    .click();
  await expectMovingVideo(page);
});

test("a failed download keeps a working retry control instead of permanently showing the poster", async ({
  page,
}) => {
  let recovered = false;
  await page.route("https://videos.pexels.com/**", (route) =>
    recovered
      ? route.fulfill({
          path: resolve("public/videos/ev-charging-1080.mp4"),
          contentType: "video/mp4",
        })
      : route.fulfill({ status: 503, body: "" }),
  );
  await page.route("**/videos/**", (route) =>
    recovered ? route.continue() : route.fulfill({ status: 503, body: "" }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const retry = page.getByRole("button", {
    name: "Retry background video",
    exact: true,
  });
  await expect(retry).toBeVisible();
  recovered = true;
  await retry.click();
  await expectMovingVideo(page);
});

test("reduced motion waits for an explicit Play gesture", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const film = page.locator('.hero-film-video[data-active="true"]');
  await expect(film).not.toHaveAttribute("autoplay");
  await page
    .getByRole("button", { name: "Play background video", exact: true })
    .click();
  await expectMovingVideo(page);
});

test("different clips transition in order and the final clip returns to the first", async ({
  page,
}) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".hero-film")).toHaveAttribute(
    "data-cycle-seconds",
    String(HERO_FILM_SECONDS),
  );
  await expect(page.locator(".hero-film-video")).toHaveCount(7);
  await expect(
    page.locator('.hero-film-video[data-active="true"]'),
  ).toHaveAttribute("data-clip", "ev-exterior");
  await expect(page.locator(".hero-film-poster")).toHaveCSS(
    "object-fit",
    "cover",
  );
  for (const video of await page.locator(".hero-film-video").all()) {
    await expect(video).toHaveCSS("object-fit", "cover");
  }
  await expectMovingVideo(page);
  const clips = heroFilmClips("hd");
  for (const [index, clip] of clips.entries()) {
    const film = page.locator(`[data-clip="${clip.id}"]`);
    await expect(film).toHaveAttribute("data-active", "true");
    expect(
      await film.evaluate((node) => (node as HTMLVideoElement).playbackRate),
    ).toBe(1.5);
    await film.evaluate(
      (node, end) => {
        const video = node as HTMLVideoElement;
        video.currentTime = end;
        video.dispatchEvent(new Event("timeupdate"));
      },
      clip.start + clip.seconds + 0.05,
    );
    await expect(
      page.locator(`[data-clip="${clips[(index + 1) % clips.length].id}"]`),
    ).toHaveAttribute("data-active", "true");
    await expectMovingVideo(page);
  }
});
