import "server-only";

import { GoogleGenAI } from "@google/genai";
import { getServerEnv } from "@/lib/env";

/** Target vector dimension matching the Postgres pgvector column `vector(768)`. */
export const GEMINI_EMBEDDING_DIMENSIONS = 768;

/**
 * Returns a configured server-only GoogleGenAI client.
 */
export function getGeminiClient(): GoogleGenAI {
  const { GEMINI_API_KEY } = getServerEnv();
  return new GoogleGenAI({ apiKey: GEMINI_API_KEY });
}

/**
 * Returns the configured Gemini vision/reasoning model ID from GEMINI_VISION_MODEL.
 */
export function getGeminiVisionModel(): string {
  return getServerEnv().GEMINI_VISION_MODEL;
}

/**
 * Returns the configured Gemini embedding model ID from GEMINI_EMBEDDING_MODEL.
 */
export function getGeminiEmbeddingModel(): string {
  return getServerEnv().GEMINI_EMBEDDING_MODEL;
}

/**
 * Generates a 768-dimensional embedding vector for the given text using the
 * configured GEMINI_EMBEDDING_MODEL.
 */
export async function embedText(text: string): Promise<number[]> {
  const ai = getGeminiClient();
  const model = getGeminiEmbeddingModel();

  const response = await ai.models.embedContent({
    model,
    contents: text,
    config: {
      outputDimensionality: GEMINI_EMBEDDING_DIMENSIONS,
    },
  });

  const values = response.embeddings?.[0]?.values;
  if (!values || values.length !== GEMINI_EMBEDDING_DIMENSIONS) {
    throw new Error(
      `Expected ${GEMINI_EMBEDDING_DIMENSIONS}-dimensional embedding, received ${values?.length ?? 0}.`
    );
  }

  return values;
}
