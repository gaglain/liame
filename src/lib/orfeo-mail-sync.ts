export function shouldSyncEmailToOrfeo(provider: string, source: string) {
  return provider === "gmail" && source === "app";
}

export function buildOrfeoEmailNote(input: {
  author: string;
  subject: string;
  from: string;
  to: string;
  cc?: string | null;
  providerMessageId: string;
  bodyHtml?: string | null;
  bodyText?: string | null;
}) {
  const plain = (input.bodyText || input.bodyHtml || "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p\s*>/gi, "\n\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 8000);
  const heading = `${input.author ? `[${input.author}] ` : ""}Email envoyé depuis Liame`;
  return [
    heading,
    `Objet : ${input.subject}`,
    `De : ${input.from}`,
    `À : ${input.to}`,
    input.cc ? `Cc : ${input.cc}` : "",
    `Référence Gmail : ${input.providerMessageId}`,
    "",
    plain,
  ].filter((line, index) => line || index > 5).join("\n").trim();
}
