import { invoke } from "@tauri-apps/api/core";

export interface CatalogHit { id: string; title: string; author: string; cover: string; blurb: string; size?: number | null }

export type CatalogId = "gutenberg" | "archive" | "comics";

export function searchCatalog(source: CatalogId, query: string) {
  return invoke<CatalogHit[]>("catalog_search", { source, query });
}

export function catalogLink(source: CatalogId, id: string) {
  return invoke<string>("catalog_link", { source, id });
}

export function searchCustom(template: string, query: string) {
  return invoke<CatalogHit[]>("custom_search", { template, query });
}
