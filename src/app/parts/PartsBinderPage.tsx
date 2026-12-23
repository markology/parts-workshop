"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Modal from "@/components/Modal";
import FeedbackForm from "@/components/FeedbackForm";
import VaultUnlockGate from "@/components/VaultUnlockGate";
import { useUIStore } from "@/features/workspace/state/stores/UI";
import PartsBinder from "./PartsBinder";
import "./partsNodes.css";
import "@xyflow/react/dist/style.css";

export default function PartsBinderPage() {
  const showFeedbackModal = useUIStore((s) => s.showFeedbackModal);
  const setShowFeedbackModal = useUIStore((s) => s.setShowFeedbackModal);
  const requestedPartId = useSearchParams()?.get("part") ?? null;

  useEffect(() => {
    const previous = document.body.style.background;
    document.body.style.background = "var(--ps-bg)";
    document.body.classList.add("parts-nodes-page");
    return () => {
      document.body.style.background = previous;
      document.body.classList.remove("parts-nodes-page");
    };
  }, []);

  return (
    <VaultUnlockGate>
      <div
        className="parts-nodes-page"
        style={{
          minHeight: "100vh",
          background: "var(--ps-bg)",
        }}
      >
        <div className="parts-collection mx-auto w-full max-w-6xl px-6">
          <PartsBinder requestedPartId={requestedPartId} />
        </div>
        <Modal
          show={showFeedbackModal}
          onClose={() => setShowFeedbackModal(false)}
          width="auto"
        >
          <FeedbackForm />
        </Modal>
      </div>
    </VaultUnlockGate>
  );
}
