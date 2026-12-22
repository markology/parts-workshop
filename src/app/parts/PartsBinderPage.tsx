"use client";

import Modal from "@/components/Modal";
import FeedbackForm from "@/components/FeedbackForm";
import PageHeader from "@/components/PageHeader";
import VaultUnlockGate from "@/components/VaultUnlockGate";
import { useUIStore } from "@/features/workspace/state/stores/UI";
import PartsBinder from "./PartsBinder";

export default function PartsBinderPage() {
  const showFeedbackModal = useUIStore((s) => s.showFeedbackModal);
  const setShowFeedbackModal = useUIStore((s) => s.setShowFeedbackModal);

  return (
    <VaultUnlockGate>
      <div className="min-h-screen text-gray-900 dark:text-white bg-gradient-to-b from-sky-50 via-indigo-50 to-rose-50 bg-[image:var(--background-gradient-dashboard)] dark:bg-[image:var(--background-gradient-dashboard)]">
        <PageHeader pageName="Parts Binder" showDashboard={true} />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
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
