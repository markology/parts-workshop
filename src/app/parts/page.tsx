import type { Metadata } from "next";
import { Suspense } from "react";
import ProtectedRoute from "@/components/ProtectedRoute";
import PartsBinderPage from "./PartsBinderPage";

export const metadata: Metadata = {
  title: "Parts | Parts Studio",
  description: "Browse your encrypted saved parts.",
};

export default function PartsPage() {
  return (
    <ProtectedRoute>
      <Suspense fallback={null}>
        <PartsBinderPage />
      </Suspense>
    </ProtectedRoute>
  );
}
