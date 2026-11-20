import { expect, test } from "bun:test";
import { analyzeSpamRisk } from "./spam-check";

test("gives a high score to a clean, personalised outreach email", () => {
  const res = analyzeSpamRisk(
    "Spectacle d'automne pour {{structure|votre salle}}",
    "{Bonjour|Salut} {{prenom|Madame, Monsieur}}, nous préparons la tournée de notre prochain spectacle et aimerions vous partager le dossier artistique. Dites-moi si vous souhaitez le recevoir ou si vous préférez ne plus recevoir nos nouvelles.",
  );
  expect(res.score >= 90).toBe(true);
  expect(res.level).toBe("safe");
});

test("flags ALL CAPS, spam words and URL shorteners as risky", () => {
  const res = analyzeSpamRisk(
    "URGENT OFFRE GRATUIT !!!",
    "Cliquez ici https://bit.ly/promo offre limitée garanti sans risque",
  );
  expect(res.level).toBe("risk");
  expect(res.issues.some((i) => i.id === "caps_subject")).toBe(true);
  expect(res.issues.some((i) => i.id === "url_shortener")).toBe(true);
  expect(res.issues.some((i) => i.id === "spam_words")).toBe(true);
});