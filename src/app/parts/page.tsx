import type { Metadata } from "next";
import ProtectedRoute from "@/components/ProtectedRoute";
import PartsBinderPage from "./PartsBinderPage";

export const metadata: Metadata = {
  title: "Parts | Parts Studio",
  description: "Browse, pin, and start sessions from your encrypted parts.",
};

export default function PartsPage() {
  return (
    <ProtectedRoute>
      <PartsBinderPage />
    </ProtectedRoute>
  );
}
