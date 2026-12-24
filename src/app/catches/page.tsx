import { Suspense } from "react";
import { JournalPage } from "@/components/journal-page";

export default function CatchesPage() {
  return (
    <Suspense>
      <JournalPage />
    </Suspense>
  );
}
