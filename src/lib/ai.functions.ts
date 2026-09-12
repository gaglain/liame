import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const Input = z.object({
  goal: z.string().trim().min(3).max(1200),
  audience: z.string().trim().max(400).optional(),
  tone: z.enum(["professional", "friendly", "direct", "premium"]),
  language: z.enum(["fr", "en"]),
});

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["name", "subject_a", "subject_b", "preheader", "body", "cta", "landing_headline"],
  properties: {
    name: { type: "string" },
    subject_a: { type: "string" },
    subject_b: { type: "string" },
    preheader: { type: "string" },
    body: { type: "string" },
    cta: { type: "string" },
    landing_headline: { type: "string" },
  },
} as const;

export const generateCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => Input.parse(input))
  .handler(async ({ data }) => {
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("missing_api_key");

    const prompt = [
      `Write a complete cold email marketing campaign in ${data.language === "fr" ? "French" : "English"}.`,
      `Goal: ${data.goal}`,
      data.audience ? `Audience: ${data.audience}` : "",
      `Tone: ${data.tone}.`,
      "Body must be plain text with short paragraphs, a single clear call to action, and no placeholder brackets other than {{first_name}} and {{company}}. Return json.",
    ]
      .filter(Boolean)
      .join("\n");

    const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": apiKey,
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify({
        model: "openai/gpt-6-astra",
        input: prompt,
        stream: true,
        reasoning: { effort: "low", summary: "auto" },
        text: { format: { type: "json_schema", name: "campaign", strict: true, schema } },
      }),
    });

    if (!res.ok || !res.body) {
      const message = await res.text().catch(() => "");
      if (res.status === 429) throw new Error("rate_limited");
      if (res.status === 402) throw new Error("payment_required");
      throw new Error(message || `ai_error_${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let text = "";

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const event = JSON.parse(payload) as {
            type?: string;
            delta?: string;
            response?: { output_text?: string };
          };
          if (event.type === "response.output_text.delta" && event.delta) text += event.delta;
          if (event.type === "response.completed" && !text && event.response?.output_text) {
            text = event.response.output_text;
          }
        } catch {
          // ignore partial frames
        }
      }
    }

    if (!text.trim()) throw new Error("empty_response");

    const parsed = JSON.parse(text) as z.infer<typeof Output>;
    return Output.parse(parsed);
  });

const Output = z.object({
  name: z.string(),
  subject_a: z.string(),
  subject_b: z.string(),
  preheader: z.string(),
  body: z.string(),
  cta: z.string(),
  landing_headline: z.string(),
});
