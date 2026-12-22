import type { Metadata } from "next";
import ProtectedRoute from "@/components/ProtectedRoute";
import PartsBinderPage from "./PartsBinderPage";

export const metadata: Metadata = {
  title: "Parts Binder | Parts Studio",
  description: "Browse, transform, and start sessions from your encrypted Parts Binder.",
};

export default function PartsPage() {
  return (
    <ProtectedRoute>
      <PartsBinderPage />
    </ProtectedRoute>
  );
}
