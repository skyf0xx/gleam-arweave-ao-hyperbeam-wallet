import { collectibleKind, type Collectible } from "@gleam/core";
import type { CollectibleTileKind } from "@gleam/ui/src/components/wallet/index.ts";
import type { useT } from "../../../i18n";

type Translate = ReturnType<typeof useT>;

export function tileKind(item: Collectible): CollectibleTileKind {
  if (item.permawebName) return "name";
  if (item.reference) return "reference";
  return collectibleKind(item.contentType);
}

export function tileKindLabel(t: Translate, item: Collectible): string {
  switch (tileKind(item)) {
    case "image":
      return t("collectibles.kindImage");
    case "video":
      return t("collectibles.kindVideo");
    case "audio":
      return t("collectibles.kindAudio");
    case "web":
      return t("collectibles.kindWeb");
    case "document":
      return t("collectibles.kindDocument");
    case "file":
      return t("collectibles.kindFile");
    case "name":
      return t("collectibles.name");
    case "reference":
      return t("collectibles.reference");
  }
}
