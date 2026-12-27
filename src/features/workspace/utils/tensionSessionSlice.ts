import type {
  TensionNodeData,
  WorkshopNode,
} from "@/features/workspace/types/Nodes";

export type TensionSessionPartSlice = {
  label: string;
  tensionDescription?: string;
};

export type TensionSessionSlice = {
  tensionTitle?: string;
  parts: TensionSessionPartSlice[];
};

/** Minimal decrypted tension context for an AI turn. Never includes the rest of the map. */
export function tensionSessionSliceFromNode(
  node: WorkshopNode | null | undefined
): TensionSessionSlice {
  if (!node || (node.type !== "tension" && node.type !== "interaction")) {
    return { parts: [] };
  }

  const data = node.data as TensionNodeData;
  const connected = Array.isArray(data.connectedNodes) ? data.connectedNodes : [];
  const title = typeof data.label === "string" ? data.label.trim() : "";

  return {
    tensionTitle: title || undefined,
    parts: connected.map((connectedNode) => {
      const label =
        connectedNode.part?.data?.label?.trim() ||
        connectedNode.part?.data?.name?.trim() ||
        "Unnamed Part";
      const description = connectedNode.tensionDescription?.trim();
      return {
        label,
        tensionDescription: description || undefined,
      };
    }),
  };
}
