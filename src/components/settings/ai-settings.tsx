"use client";

import * as React from "react";
import useSWR, { mutate } from "swr";
import { ExternalLink, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { DEFAULT_MODEL, FALLBACK_MODELS, type AIProvider, type ModelOption } from "@/lib/ai-models";
import { patchJson } from "@/lib/fetcher";
import { cn } from "@/lib/utils";

interface AIConfig {
  provider: AIProvider;
  hasOpenAIKey: boolean;
  hasGeminiKey: boolean;
  ollamaUrl: string;
  shareDetails: boolean;
  openaiModel: string;
  geminiModel: string;
  ollamaModel: string;
}

const PROVIDERS: Array<{ id: AIProvider; name: string }> = [
  { id: "openai", name: "OpenAI" },
  { id: "gemini", name: "Gemini" },
  { id: "ollama", name: "Ollama" },
];

const KEY_PAGE = {
  openai: { name: "OpenAI", href: "https://platform.openai.com/api-keys" },
  gemini: { name: "Google AI Studio", href: "https://aistudio.google.com/apikey" },
};

const modelsKey = (provider: AIProvider) => `/api/ai/models?provider=${provider}`;

export function AISettings() {
  const { data: config, mutate: mutateConfig } = useSWR<AIConfig>("/api/ai/config");

  const [provider, setProvider] = React.useState<AIProvider>("openai");
  const [keys, setKeys] = React.useState({ openai: "", gemini: "" });
  const [ollamaUrl, setOllamaUrl] = React.useState("http://localhost:11434");
  const [models, setModels] = React.useState<Record<AIProvider, string>>(DEFAULT_MODEL);
  const [shareDetails, setShareDetails] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!config) return;
    setProvider(config.provider);
    setOllamaUrl(config.ollamaUrl);
    setShareDetails(config.shareDetails);
    setModels({ openai: config.openaiModel, gemini: config.geminiModel, ollama: config.ollamaModel });
  }, [config]);

  const onSave = async () => {
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        provider,
        ollamaUrl,
        shareDetails,
        openaiModel: models.openai.trim() || DEFAULT_MODEL.openai,
        geminiModel: models.gemini.trim() || DEFAULT_MODEL.gemini,
        ollamaModel: models.ollama.trim() || DEFAULT_MODEL.ollama,
      };
      if (keys.openai.trim()) payload.openaiApiKey = keys.openai.trim();
      if (keys.gemini.trim()) payload.geminiApiKey = keys.gemini.trim();
      await patchJson("/api/ai/config", payload);
      toast.success("AI settings saved");
      setKeys({ openai: "", gemini: "" });
      mutateConfig();
      // A new key or address means a new list.
      mutate(modelsKey(provider));
    } catch {
      toast.error("Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const setModel = (value: string) => setModels((m) => ({ ...m, [provider]: value }));
  const hasKey = provider === "openai" ? config?.hasOpenAIKey : config?.hasGeminiKey;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">AI Assistant Configuration</CardTitle>
        <CardDescription>Configure the AI provider for the chat assistant.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ProviderPicker value={provider} onChange={setProvider} config={config} />

        {provider === "ollama" ? (
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="ollama-url" className="text-xs">Ollama URL</Label>
            <Input id="ollama-url" value={ollamaUrl} onChange={(e) => setOllamaUrl(e.target.value)} />
          </div>
        ) : (
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="ai-key" className="text-xs">{provider === "openai" ? "OpenAI API Key" : "Gemini API Key"}</Label>
            <Input
              id="ai-key"
              type="password"
              autoComplete="off"
              placeholder={hasKey ? "••••••(configured)" : provider === "openai" ? "sk-..." : "From Google AI Studio"}
              value={keys[provider]}
              onChange={(e) => setKeys((k) => ({ ...k, [provider]: e.target.value }))}
            />
            <a
              href={KEY_PAGE[provider].href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              Get a key from {KEY_PAGE[provider].name}
              <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </div>
        )}

        <ModelPicker
          key={provider}
          provider={provider}
          value={models[provider]}
          onChange={setModel}
          needsKey={provider !== "ollama" && !hasKey}
        />

        <Separator />

        <div className="flex max-w-sm items-center justify-between gap-4">
          <div>
            <p className="text-sm font-medium">Share full transaction details</p>
            <p className="text-xs text-muted-foreground">
              Off: it sees balances, holdings, budgets, upcoming bills and totals. On: it can also look up single transactions and people you lend to.
            </p>
          </div>
          <Switch checked={shareDetails} onCheckedChange={setShareDetails} />
        </div>

        <Button onClick={onSave} disabled={saving}>{saving ? "Saving..." : "Save AI settings"}</Button>
      </CardContent>
    </Card>
  );
}

/** Every provider in view, with whether it is ready to use. */
function ProviderPicker({
  value,
  onChange,
  config,
}: {
  value: AIProvider;
  onChange: (provider: AIProvider) => void;
  config?: AIConfig;
}) {
  const status = (id: AIProvider) => {
    if (!config) return "\u00a0";
    const ready = id === "ollama" || (id === "openai" ? config.hasOpenAIKey : config.hasGeminiKey);
    if (!ready) return "No key";
    if (config.provider === id) return "In use";
    return id === "ollama" ? "Local" : "Ready";
  };
  return (
    <fieldset className="max-w-xl">
      <legend className="mb-1.5 text-xs font-medium leading-none">Provider</legend>
      <div className="grid grid-cols-3 gap-2">
        {PROVIDERS.map(({ id, name }) => (
          <label
            key={id}
            className="flex cursor-pointer flex-col gap-0.5 rounded-2xl px-3.5 py-3 ring-1 ring-inset ring-border transition-[box-shadow,background-color] hover:bg-foreground/[0.03] has-[:checked]:bg-foreground/[0.04] has-[:checked]:ring-2 has-[:checked]:ring-foreground has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring sm:px-4"
          >
            <input
              type="radio"
              name="ai-provider"
              value={id}
              checked={value === id}
              onChange={() => onChange(id)}
              className="sr-only"
            />
            <span className="truncate text-sm font-semibold tracking-tight">{name}</span>
            <span className="truncate text-xs text-muted-foreground">{status(id)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ModelPicker({
  provider,
  value,
  onChange,
  needsKey,
}: {
  provider: AIProvider;
  value: string;
  onChange: (model: string) => void;
  needsKey: boolean;
}) {
  const { data, isValidating, mutate: reload } = useSWR<{ models: ModelOption[]; live: boolean; error: string | null }>(
    modelsKey(provider),
    { revalidateOnFocus: false },
  );
  const [custom, setCustom] = React.useState(false);

  // The default and the current choice are always listed, even if the provider leaves them out.
  const fetched = data?.models ?? FALLBACK_MODELS[provider];
  const extra = [
    ...FALLBACK_MODELS[provider].filter((m) => m.id === DEFAULT_MODEL[provider]),
    ...(value ? [{ id: value, label: value }] : []),
  ].filter((m, i, all) => !fetched.some((f) => f.id === m.id) && all.findIndex((x) => x.id === m.id) === i);
  const options = [...extra, ...fetched];

  return (
    <div className="max-w-sm space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs">Model</Label>
        <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[11px]" onClick={() => reload()} disabled={isValidating || needsKey}>
          <RefreshCw className={cn("!size-3", isValidating && "animate-spin")} /> Refresh list
        </Button>
      </div>
      <Select
        value={custom ? "custom" : value}
        onValueChange={(next) => {
          setCustom(next === "custom");
          if (next !== "custom") onChange(next);
        }}
      >
        <SelectTrigger aria-label="AI model"><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map((m) => (
            <SelectItem key={m.id} value={m.id}>
              {m.label}
              {m.id === DEFAULT_MODEL[provider] ? " · recommended" : ""}
            </SelectItem>
          ))}
          <SelectItem value="custom">Custom model ID</SelectItem>
        </SelectContent>
      </Select>
      {custom ? (
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={DEFAULT_MODEL[provider]} aria-label="Custom model ID" />
      ) : null}
      <p className={cn("text-[11px]", data?.error ? "text-destructive" : "text-muted-foreground")}>
        {needsKey
          ? "Save your API key and the full, current model list loads here."
          : data?.error
            ? `Couldn't load the model list: ${data.error}`
            : data?.live
              ? `${data.models.length} models available to you now, straight from the provider.`
              : "Loading the current model list…"}
      </p>
    </div>
  );
}
