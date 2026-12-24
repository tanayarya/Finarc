"use client";

import * as React from "react";
import useSWR, { mutate } from "swr";
import { RefreshCw } from "lucide-react";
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
        <div className="max-w-sm space-y-1.5">
          <Label className="text-xs">Provider</Label>
          <Select value={provider} onValueChange={(v) => setProvider(v as AIProvider)}>
            <SelectTrigger aria-label="AI provider"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="openai">OpenAI</SelectItem>
              <SelectItem value="gemini">Google Gemini</SelectItem>
              <SelectItem value="ollama">Ollama (Local)</SelectItem>
            </SelectContent>
          </Select>
        </div>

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

        <div className="flex max-w-sm items-center justify-between">
          <div>
            <p className="text-sm font-medium">Share full transaction details</p>
            <p className="text-xs text-muted-foreground">Off = AI sees only summaries. On = AI sees individual transactions.</p>
          </div>
          <Switch checked={shareDetails} onCheckedChange={setShareDetails} />
        </div>

        <Button onClick={onSave} disabled={saving}>{saving ? "Saving..." : "Save AI settings"}</Button>
      </CardContent>
    </Card>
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
