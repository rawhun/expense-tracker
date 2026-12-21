import { z } from "zod"

export const providers = ["openai", "groq"] as const
export type Provider = (typeof providers)[number]
export const providerNames = { openai: "OpenAI", groq: "Groq", custom: "Custom" }
export const models = { openai: "gpt-4.1-mini", groq: "openai/gpt-oss-20b" }
export const embeddingModel = "text-embedding-3-small"

export function validKey(value: string, provider: Provider) {
  return value.length >= 20 && value.length <= 512 &&
    (provider === "openai" ? /^sk-[a-zA-Z0-9_-]+$/ : /^gsk_[a-zA-Z0-9_-]+$/).test(value)
}

export const modelName = z.string().trim().min(1).max(200)
  .regex(/^[\p{L}\p{N}_][\p{L}\p{N}_./@:+-]*$/u)
  .refine(v => !v.includes("..") && !v.includes("://") && !/(?:sk-|gsk_|AIza|xai-|gh[pousr]_)[A-Za-z0-9_-]{8,}/i.test(v))

const id = z.string().regex(/^S([1-9]|1\d|20)$/)
export const coachRequest = z.object({
  provider: z.enum(providers),
  semantic: z.boolean(),
  model: modelName.optional(),
  question: z.string().trim().min(2).max(420),
  facts: z.array(z.object({
    id, text: z.string().trim().min(1).max(480),
    kind: z.enum(["period", "purchase", "merchant", "category", "comparison", "budget", "goal", "method", "pattern"]),
  }).strict()).min(1).max(20),
}).strict().refine(v => new Set(v.facts.map(f => f.id)).size === v.facts.length &&
  (!v.semantic || v.provider === "openai"))

export type CoachRequest = z.infer<typeof coachRequest>

export const coachResponse = z.object({
  insight: z.string().trim().min(1).max(370),
  nextStep: z.string().trim().max(230),
  citations: z.array(id).min(1).max(4),
  method: z.enum(["hybrid", "keyword", "keyword-fallback"]),
}).strict()
export type CoachResponse = z.infer<typeof coachResponse>
