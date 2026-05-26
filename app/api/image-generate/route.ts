import { NextResponse } from "next/server";

export const runtime = "nodejs";

type Provider = "openai" | "gemini";

function getText(form: FormData, key: string, fallback = "") {
  const value = form.get(key);
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function getMimeFromBase64(value: string) {
  if (value.startsWith("/9j/")) return "image/jpeg";
  if (value.startsWith("UklGR")) return "image/webp";
  return "image/png";
}

function getOpenAISize(aspectRatio: string) {
  if (aspectRatio === "1:1") return "1024x1024";
  if (aspectRatio === "2:3" || aspectRatio === "9:16") return "1024x1536";
  return "1536x1024";
}

function addRenderPreferences(prompt: string, aspectRatio: string, resolution: string) {
  return `${prompt}\n\nAspect ratio: ${aspectRatio}. Resolution target: ${resolution}.`;
}

async function getReferenceParts(form: FormData) {
  const files = form.getAll("references").filter((value) => value instanceof File);

  return Promise.all(
    files.map(async (file) => ({
      inline_data: {
        mime_type: file.type || "image/png",
        data: Buffer.from(await file.arrayBuffer()).toString("base64"),
      },
    })),
  );
}

async function generateWithOpenAI(form: FormData) {
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return NextResponse.json({ error: "OPENAI_API_KEY is missing in .env.local." }, { status: 400 });
  }

  const prompt = getText(form, "prompt");
  const model = getText(form, "model", process.env.OPENAI_IMAGE_MODEL || "gpt-image-2");
  const aspectRatio = getText(form, "aspectRatio", "1:1");
  const resolution = getText(form, "resolution", "2K");
  const size = getOpenAISize(aspectRatio);
  const quality = getText(form, "quality", "high");
  const count = Math.min(Number(getText(form, "count", "1")) || 1, 4);
  const references = form.getAll("references").filter((value) => value instanceof File);

  if (!prompt) {
    return NextResponse.json({ error: "Prompt is required." }, { status: 400 });
  }

  const endpoint = references.length
    ? "https://api.openai.com/v1/images/edits"
    : "https://api.openai.com/v1/images/generations";

  let body: BodyInit;
  let headers: HeadersInit = { Authorization: `Bearer ${apiKey}` };

  if (references.length) {
    const editBody = new FormData();
    editBody.set("model", model);
    editBody.set("prompt", addRenderPreferences(prompt, aspectRatio, resolution));
    editBody.set("size", size);
    editBody.set("quality", quality);
    editBody.set("n", String(count));
    references.forEach((file) => editBody.append("image[]", file));
    body = editBody;
  } else {
    headers = { ...headers, "Content-Type": "application/json" };
    body = JSON.stringify({
      model,
      prompt: addRenderPreferences(prompt, aspectRatio, resolution),
      size,
      quality,
      n: count,
    });
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body,
  });

  const result = await response.json();

  if (!response.ok) {
    return NextResponse.json(
      { error: result?.error?.message || "OpenAI image generation failed." },
      { status: response.status },
    );
  }

  const images = (result.data || [])
    .map((item: { b64_json?: string; url?: string }) => {
      if (item.b64_json) {
        return {
          url: `data:image/png;base64,${item.b64_json}`,
          provider: "openai",
        };
      }

      return item.url ? { url: item.url, provider: "openai" } : null;
    })
    .filter(Boolean);

  return NextResponse.json({ images, usage: result.usage ?? null });
}

async function generateWithGemini(form: FormData) {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    return NextResponse.json({ error: "GEMINI_API_KEY is missing in .env.local." }, { status: 400 });
  }

  const prompt = getText(form, "prompt");
  const model = getText(form, "model", process.env.GEMINI_IMAGE_MODEL || "gemini-3-pro-image-preview");
  const aspectRatio = getText(form, "aspectRatio", "1:1");
  const resolution = getText(form, "resolution", "2K");
  const referenceParts = await getReferenceParts(form);

  if (!prompt) {
    return NextResponse.json({ error: "Prompt is required." }, { status: 400 });
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [...referenceParts, { text: addRenderPreferences(prompt, aspectRatio, resolution) }],
          },
        ],
      }),
    },
  );

  const result = await response.json();

  if (!response.ok) {
    return NextResponse.json(
      { error: result?.error?.message || "Gemini image generation failed." },
      { status: response.status },
    );
  }

  const images =
    result?.candidates?.[0]?.content?.parts
      ?.filter((part: { inlineData?: { data?: string } }) => part.inlineData?.data)
      .map((part: { inlineData: { data: string; mimeType?: string } }) => ({
        url: `data:${part.inlineData.mimeType || getMimeFromBase64(part.inlineData.data)};base64,${part.inlineData.data}`,
        provider: "gemini",
      })) || [];

  return NextResponse.json({ images, usage: result.usageMetadata ?? null });
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const provider = getText(form, "provider", "openai") as Provider;

    if (provider === "openai") return generateWithOpenAI(form);
    if (provider === "gemini") return generateWithGemini(form);

    return NextResponse.json({ error: "Unsupported provider." }, { status: 400 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected image generation error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
