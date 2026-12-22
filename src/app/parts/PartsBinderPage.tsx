"use client";

import { useEffect } from "react";
import Modal from "@/components/Modal";
import FeedbackForm from "@/components/FeedbackForm";
import VaultUnlockGate from "@/components/VaultUnlockGate";
import { useUIStore } from "@/features/workspace/state/stores/UI";
import PartsBinder from "./PartsBinder";

export default function PartsBinderPage() {
  const showFeedbackModal = useUIStore((s) => s.showFeedbackModal);
  const setShowFeedbackModal = useUIStore((s) => s.setShowFeedbackModal);

  useEffect(() => {
    const previous = document.body.style.background;
    document.body.style.background = "#FAF8F4";
    return () => {
      document.body.style.background = previous;
    };
  }, []);

  return (
    <VaultUnlockGate>
      <div
        className="text-[#1C1A17]"
        style={{
          minHeight: "100vh",
          background: "#FAF8F4",
          padding: "24px 24px 110px",
        }}
      >
        <div className="mx-auto w-full" style={{ maxWidth: 1040 }}>
          <PartsBinder />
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
