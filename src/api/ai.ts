import { api } from "./client";

export type KeywordResponse = {
  keywords: string[];
};

export async function generateKeywords(text: string): Promise<string[]> {
  const res = await api.post<KeywordResponse>("/ai/keywords", { text });
  return res.data.keywords;
}