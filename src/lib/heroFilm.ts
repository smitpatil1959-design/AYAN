export type HeroFilmQuality = "4k" | "hd" | "mobile";

export function heroFilmQuality(input: {
  width: number;
  pixelRatio: number;
  saveData?: boolean;
  downlink?: number;
  effectiveType?: string;
}): HeroFilmQuality {
  const slow = ["slow-2g", "2g", "3g"].includes(input.effectiveType ?? "");
  if (input.width <= 700 || input.saveData || slow) return "mobile";
  if (
    input.width >= 1280 &&
    input.width * Math.min(input.pixelRatio, 3) >= 2560 &&
    (input.downlink === undefined || input.downlink >= 6)
  )
    return "4k";
  return "hd";
}

export const HERO_FILM_PLAYBACK_RATE = 1.5;
export const HERO_FILM_SECONDS = 20;
export const HERO_FILM_TRANSITION_MS = 350;
export const HERO_FILM_POSTER =
  "https://images.pexels.com/videos/34194673/automobile-selfi-tesla-transportation-34194673.jpeg?auto=compress&w=1920&h=1080&dpr=1";

// Seven new widescreen EV shots. Only verified provider URLs are used.
// These HD/1440p sources are shared by quality tiers until derivatives exist.
export function heroFilmClips(_quality: HeroFilmQuality) {
  const cdn = "https://videos.pexels.com/video-files/";
  const clips = [
    {
      id: "ev-exterior",
      chapter: "exterior",
      file: "34194673/14493663_2560_1440_30fps.mp4",
      start: 0,
      seconds: 4.5,
      credit: "Foster",
      page: "https://www.pexels.com/video/sleek-tesla-model-x-in-urban-environment-34194673/",
    },
    {
      id: "urban-drive",
      chapter: "drive",
      file: "32024439/13650084_2560_1440_30fps.mp4",
      start: 8,
      seconds: 4.5,
      credit: "mygiguser",
      page: "https://www.pexels.com/video/tesla-self-driving-car-interior-view-32024439/",
    },
    {
      id: "charging-hub",
      chapter: "hub",
      file: "9790001/9790001-hd_1920_1080_30fps.mp4",
      start: 0,
      seconds: 4.5,
      credit: "Kindel Media",
      page: "https://www.pexels.com/video/close-up-footage-of-parked-electric-cars-9790001/",
    },
    {
      id: "charger-handle",
      chapter: "connect",
      file: "9789995/9789995-hd_1920_1080_30fps.mp4",
      start: 1,
      seconds: 3,
      credit: "Kindel Media",
      page: "https://www.pexels.com/video/a-person-getting-the-charging-port-9789995/",
    },
    {
      id: "connected-ev",
      chapter: "charge",
      file: "9789997/9789997-hd_1920_1080_30fps.mp4",
      start: 1,
      seconds: 4.5,
      credit: "Kindel Media",
      page: "https://www.pexels.com/video/charging-the-electric-car-9789997/",
    },
    {
      id: "ev-wheel",
      chapter: "detail",
      file: "8065325/8065325-hd_1920_1080_25fps.mp4",
      start: 0.5,
      seconds: 3,
      credit: "Ammad Rasool",
      page: "https://www.pexels.com/video/a-luxury-tesla-car-8065325/",
    },
    {
      id: "onward-drive",
      chapter: "journey",
      file: "33016018/14075315_2560_1440_30fps.mp4",
      start: 12,
      seconds: 6,
      credit: "mygiguser",
      page: "https://www.pexels.com/video/autonomous-electric-car-on-scenic-drive-33016018/",
    },
  ];
  return clips.map(({ file, ...clip }) => ({
    ...clip,
    playbackRate: HERO_FILM_PLAYBACK_RATE,
    sources: [cdn + file],
  }));
}
