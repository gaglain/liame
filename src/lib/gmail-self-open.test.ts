import { expect, test } from "bun:test";
import { replaceGmailSentCopy, sendViaGmail } from "./gmail.server";

const compose = {
  from: "laurent@example.fr",
  to: ["contact@example.fr"],
  subject: "Programmation 2027",
  html: `<p>Bonjour</p><a href="https://liame.gaglain.fr/api/public/t/c?r=abc&u=https%3A%2F%2Fexample.fr">Voir</a><img src="https://liame.gaglain.fr/api/public/t/o?r=abc" />`,
  messageId: "<same-message@example.fr>",
  date: "Fri, 27 Nov 2026 13:24:00 GMT",
};
const cleanHtml = `<p>Bonjour</p><a href="https://example.fr">Voir</a>`;

function decodeInsertedHtml(raw: string) {
  const mime = Buffer.from(raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  const encodedBody = mime.split("\r\n\r\n").at(-1);
  if (!encodedBody) throw new Error("missing_mime_body");
  return { mime, html: Buffer.from(encodedBody, "base64").toString("utf8") };
}

test("le destinataire garde le suivi pendant que la copie Envoyés est remplacée", async () => {
  const previousFetch = globalThis.fetch;
  const previousLovableKey = process.env["LOVABLE_API_KEY"];
  const previousGmailKey = process.env["GOOGLE_MAIL_API_KEY"];
  const calls: { url: string; body?: Record<string, unknown> }[] = [];
  process.env["LOVABLE_API_KEY"] = "test-key";
  process.env["GOOGLE_MAIL_API_KEY"] = "test-key";
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : undefined;
    calls.push({ url, ...(body ? { body } : {}) });
    if (url.endsWith("/users/me/messages/send")) return Response.json({ id: "tracked-id", threadId: "thread-id" });
    if (url.includes("/users/me/messages?internalDateSource=dateHeader")) return Response.json({ id: "clean-id" });
    if (url.endsWith("/users/me/messages/tracked-id/trash")) return Response.json({ id: "tracked-id" });
    return new Response("unexpected_call", { status: 500 });
  };

  try {
    const id = await sendViaGmail({ ...compose, sentCopyHtml: cleanHtml });
    expect(id).toBe("gmail:clean-id");
    const sent = calls.find((call) => call.url.endsWith("/users/me/messages/send"));
    const inserted = calls.find((call) => call.url.includes("/users/me/messages?internalDateSource=dateHeader"));
    const sentHtml = decodeInsertedHtml(String(sent?.body?.["raw"])).html;
    const insertedHtml = decodeInsertedHtml(String(inserted?.body?.["raw"])).html;
    expect(sentHtml.includes("/api/public/t/o?r=abc")).toBe(true);
    expect(sentHtml.includes("/api/public/t/c?r=abc")).toBe(true);
    expect(insertedHtml).toBe(cleanHtml);
    expect(insertedHtml.includes("/api/public/t/")).toBe(false);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousLovableKey === undefined) delete process.env["LOVABLE_API_KEY"];
    else process.env["LOVABLE_API_KEY"] = previousLovableKey;
    if (previousGmailKey === undefined) delete process.env["GOOGLE_MAIL_API_KEY"];
    else process.env["GOOGLE_MAIL_API_KEY"] = previousGmailKey;
  }
});

test("la copie Gmail Envoyés ne contient ni pixel ni lien de suivi", async () => {
  const calls: { path: string; body?: Record<string, unknown> }[] = [];
  const gateway = async (path: string, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) as Record<string, unknown> : undefined;
    calls.push({ path, ...(body ? { body } : {}) });
    if (path.startsWith("/users/me/messages?")) return Response.json({ id: "clean-id" });
    if (path === "/users/me/messages/tracked-id/trash") return Response.json({ id: "tracked-id" });
    throw new Error(`unexpected_call: ${path}`);
  };

  const id = await replaceGmailSentCopy(gateway, compose, cleanHtml, "tracked-id", "thread-id");

  expect(id).toBe("clean-id");
  const insert = calls.find((call) => call.path.startsWith("/users/me/messages?"));
  expect(insert?.body?.["labelIds"]).toEqual(["SENT"]);
  expect(insert?.body?.["threadId"]).toBe("thread-id");
  const raw = insert?.body?.["raw"];
  expect(typeof raw).toBe("string");
  const { mime, html } = decodeInsertedHtml(String(raw));
  expect(html).toBe(cleanHtml);
  expect(html.includes("/api/public/t/")).toBe(false);
  expect(mime.includes("Message-ID: <same-message@example.fr>")).toBe(true);
  expect(calls.some((call) => call.path === "/users/me/messages/tracked-id/trash")).toBe(true);
});

test("la copie propre est retirée si la copie suivie ne peut pas être déplacée", async () => {
  const paths: string[] = [];
  const gateway = async (path: string) => {
    paths.push(path);
    if (path.startsWith("/users/me/messages?")) return Response.json({ id: "clean-id" });
    if (path === "/users/me/messages/tracked-id/trash") throw new Error("trash_failed");
    if (path === "/users/me/messages/clean-id/trash") return Response.json({ id: "clean-id" });
    throw new Error(`unexpected_call: ${path}`);
  };

  let error = "";
  try {
    await replaceGmailSentCopy(gateway, compose, cleanHtml, "tracked-id");
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "unknown";
  }
  expect(error).toBe("trash_failed");
  expect(paths).toEqual([
    "/users/me/messages?internalDateSource=dateHeader",
    "/users/me/messages/tracked-id/trash",
    "/users/me/messages/clean-id/trash",
  ]);
});
