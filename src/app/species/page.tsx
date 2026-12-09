import { Suspense } from "react";
import FishFieldGuide from "@/components/fish-field-guide";
import "./field-guide.css";

export default function SpeciesPage() {
  return (
    <Suspense>
      <FishFieldGuide />
    </Suspense>
  );
}
