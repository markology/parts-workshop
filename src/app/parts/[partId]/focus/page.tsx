import type { Metadata } from "next";
import ProtectedRoute from "@/components/ProtectedRoute";
import VaultUnlockGate from "@/components/VaultUnlockGate";
import PageHeader from "@/components/PageHeader";
import PartFocusSession from "../../PartFocusSession";

export const metadata: Metadata = {
  title: "Focus Session | Parts Studio",
  description: "Fill out a canonical part without creating a throwaway map.",
};

export default async function PartFocusPage({
  params,
}: {
  params: Promise<{ partId: string }>;
}) {
  const { partId } = await params;
  return (
    <ProtectedRoute>
      <VaultUnlockGate>
        <div className="min-h-screen bg-gradient-to-b from-sky-50 via-indigo-50 to-rose-50 text-gray-900">
          <PageHeader pageName="Focus Session" showDashboard={true} />
          <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
            <PartFocusSession partId={partId} />
          </div>
        </div>
      </VaultUnlockGate>
    </ProtectedRoute>
  );
}
