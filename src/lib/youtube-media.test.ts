import { expect, test } from "bun:test";
import { youtubeVideoId } from "./youtube-media";

test("le lien YouTube non répertorié du formulaire est reconnu", () => {
  expect(youtubeVideoId("https://youtu.be/hlhWRIiziB4")).toBe("hlhWRIiziB4");
});
test("les formats YouTube usuels désignent la même vidéo", () => {
  for (const url of ["https://youtu.be/hlhWRIiziB4?si=abc", "https://www.youtube.com/watch?v=hlhWRIiziB4&t=12s", "https://www.youtube.com/embed/hlhWRIiziB4", "https://m.youtube.com/shorts/hlhWRIiziB4", "https://www.youtube.com/live/hlhWRIiziB4", "https://www.youtube-nocookie.com/embed/hlhWRIiziB4"]) {
    expect(youtubeVideoId(url)).toBe("hlhWRIiziB4");
  }
});
test("les fichiers directs restent natifs et les faux hôtes sont refusés", () => {
  for (const url of ["https://example.org/video.mp4", "https://youtube.com.evil.test/watch?v=hlhWRIiziB4", "https://evil.test/?v=hlhWRIiziB4", "javascript:alert(1)", "https://youtu.be/invalid", ""]) expect(youtubeVideoId(url)).toBe(null);
});