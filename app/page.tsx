"use client";

import { DragEvent, FormEvent, useEffect, useMemo, useState } from "react";

type Provider = "openai" | "gemini";

type GeneratedImage = {
  url: string;
  provider: Provider;
};

type ModelOption = {
  id: string;
  label: string;
  provider: Provider;
};

type AspectOption = {
  value: string;
  label: string;
  shape: "square" | "landscape" | "portrait" | "wide" | "tall";
};

type QualityOption = {
  value: string;
  label: string;
  description: string;
};

type ResolutionOption = {
  value: string;
  label: string;
  description: string;
};

const modelOptions: ModelOption[] = [
  { id: "gemini-3-pro-image-preview", label: "Nano Banana Pro", provider: "gemini" },
  { id: "gpt-image-2", label: "GPT Image 2", provider: "openai" },
];

const aspectOptions: AspectOption[] = [
  { value: "1:1", label: "1:1", shape: "square" },
  { value: "3:2", label: "3:2", shape: "landscape" },
  { value: "2:3", label: "2:3", shape: "portrait" },
  { value: "16:9", label: "16:9", shape: "wide" },
  { value: "9:16", label: "9:16", shape: "tall" },
];

const qualityOptions: QualityOption[] = [
  { value: "low", label: "Low", description: "Fastest and cheapest" },
  { value: "medium", label: "Medium", description: "Balanced visuals" },
  { value: "high", label: "High", description: "Best visual fidelity" },
];

const resolutionOptions: ResolutionOption[] = [
  { value: "1K", label: "1K", description: "1024px" },
  { value: "2K", label: "2K", description: "2048px" },
  { value: "4K", label: "4K", description: "4096px" },
];

export default function Home() {
  const [activeTab, setActiveTab] = useState<"image" | "video">("image");
  const [model, setModel] = useState(modelOptions[0].id);
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState("1:1");
  const [quality, setQuality] = useState("high");
  const [resolution, setResolution] = useState("2K");
  const [count, setCount] = useState("1");
  const [references, setReferences] = useState<File[]>([]);
  const [images, setImages] = useState<GeneratedImage[]>([]);
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const navItems = useMemo(
    () => [
      { id: "image" as const, label: "Image Gen" },
      { id: "video" as const, label: "Video Gen" },
    ],
    [],
  );

  const activeModel = modelOptions.find((option) => option.id === model) || modelOptions[0];
  const activeAspect = aspectOptions.find((option) => option.value === aspectRatio) || aspectOptions[0];
  const activeQuality = qualityOptions.find((option) => option.value === quality) || qualityOptions[2];
  const activeResolution = resolutionOptions.find((option) => option.value === resolution) || resolutionOptions[1];

  const referencePreviews = useMemo(
    () => references.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [references],
  );

  useEffect(() => {
    return () => {
      referencePreviews.forEach((preview) => URL.revokeObjectURL(preview.url));
    };
  }, [referencePreviews]);

  const addReferenceFiles = (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((file) => file.type.startsWith("image/"));
    if (!imageFiles.length) return;

    setReferences((current) => [...current, ...imageFiles].slice(0, 8));
  };

  const removeReference = (indexToRemove: number) => {
    setReferences((current) => current.filter((_, index) => index !== indexToRemove));
  };

  const onDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragging(true);
  };

  const onDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragging(false);
    addReferenceFiles(event.dataTransfer.files);
  };

  const generate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsGenerating(true);

    const form = new FormData();
    form.set("provider", activeModel.provider);
    form.set("model", activeModel.id);
    form.set("prompt", prompt);
    form.set("aspectRatio", aspectRatio);
    form.set("quality", quality);
    form.set("resolution", resolution);
    form.set("count", count);
    references.forEach((file) => form.append("references", file));

    try {
      const response = await fetch("/api/image-generate", {
        method: "POST",
        body: form,
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Image generation failed.");
      }

      setImages(result.images || []);
      if (!result.images?.length) {
        setError("The provider responded, but no image was returned.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand-row">ScaleOS</div>

        <nav className="nav-stack" aria-label="Primary">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={activeTab === item.id ? "nav-item active" : "nav-item"}
              onClick={() => setActiveTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      <section className="workspace">
        {activeTab === "image" ? (
          <form className="image-workspace" onSubmit={generate}>
            <section className="output-stage" aria-label="Generated images">
              {images.length ? (
                <div className="image-grid">
                  {images.map((image, index) => (
                    <article className="image-card" key={`${image.url}-${index}`}>
                      <img src={image.url} alt={`Generated result ${index + 1}`} />
                      <div className="image-actions">
                        <span>{image.provider}</span>
                        <a href={image.url} download={`scaleos-${image.provider}-${index + 1}.png`}>
                          Download
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="empty-stage" />
              )}
            </section>

            <section
              className={isDragging ? "composer-panel drag-active" : "composer-panel"}
              aria-label="Prompt composer"
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
            >
              {referencePreviews.length ? (
                <div className="reference-row">
                  {referencePreviews.map((preview, index) => (
                    <div key={`${preview.file.name}-${preview.file.size}`} className="reference-card">
                      <img src={preview.url} alt={preview.file.name} />
                      <button type="button" aria-label="Remove reference" onClick={() => removeReference(index)}>
                        x
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="drop-hint">Drop reference images here</div>
              )}

              <textarea
                id="prompt"
                className="prompt-input"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                rows={4}
                placeholder="Describe the image..."
              />

              {error ? <p className="error-message">{error}</p> : null}

              <div className="composer-footer">
                <div className="control-strip">
                  <div className="control-menu">
                    <button className="menu-trigger" type="button">
                      {activeModel.label}
                    </button>
                    <div className="control-popover compact">
                      {modelOptions.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          className={model === option.id ? "menu-option selected" : "menu-option"}
                          onClick={() => setModel(option.id)}
                        >
                          <span>{option.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="control-menu">
                    <button className="menu-trigger" type="button">
                      {activeQuality.label}
                    </button>
                    <div className="control-popover">
                      <p className="popover-title">Select quality</p>
                      {qualityOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={quality === option.value ? "menu-option selected" : "menu-option"}
                          onClick={() => setQuality(option.value)}
                        >
                          <span>{option.label}</span>
                          <small>{option.description}</small>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="control-menu">
                    <button className="menu-trigger" type="button">
                      {activeResolution.label}
                    </button>
                    <div className="control-popover">
                      <p className="popover-title">Select resolution</p>
                      {resolutionOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={resolution === option.value ? "menu-option selected" : "menu-option"}
                          onClick={() => setResolution(option.value)}
                        >
                          <span>{option.label}</span>
                          <small>{option.description}</small>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="control-strip right">
                  <div className="control-menu">
                    <button className="menu-trigger aspect-trigger" type="button">
                      <span className={`aspect-shape ${activeAspect.shape}`} />
                      <span>{activeAspect.label}</span>
                    </button>
                    <div className="control-popover aspect-popover">
                      {aspectOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          className={aspectRatio === option.value ? "aspect-option selected" : "aspect-option"}
                          onClick={() => setAspectRatio(option.value)}
                        >
                          <span className={`aspect-shape ${option.shape}`} />
                          <span>{option.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="count-stepper" aria-label="Outputs">
                    <button type="button" onClick={() => setCount(String(Math.max(1, Number(count) - 1)))}>
                      -
                    </button>
                    <span>{count}</span>
                    <button type="button" onClick={() => setCount(String(Math.min(4, Number(count) + 1)))}>
                      +
                    </button>
                  </div>

                  <button className="primary-button" disabled={isGenerating || !prompt.trim()}>
                    {isGenerating ? <span className="spinner" /> : null}
                    {isGenerating ? "Generating" : "Generate"}
                  </button>
                </div>
              </div>
            </section>
          </form>
        ) : (
          <section className="coming-soon">
            <h1>Video Gen</h1>
            <p>Kling integration later.</p>
          </section>
        )}
      </section>
    </main>
  );
}
