"use client";

import { TriangleAlert } from "lucide-react";
import { useBangwit } from "@/components/bangwit-provider";
import { PolicyDocument } from "@/components/policy-document";

export default function PoliciesPage() {
  const { dict } = useBangwit();
  const reviewNotice = dict.privacyPage.reviewNotice;

  return (
    <main className="ui-page ui-page--wide">
      <header className="ui-page-header">
        <h1 className="ui-page-title">{dict.policy.title}</h1>
        {reviewNotice && <p className="policy-review"><TriangleAlert size={16} aria-hidden="true" />{reviewNotice}</p>}
      </header>
      <p className="mt-1 text-sm text-muted">{dict.policy.desc}</p>

      <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950">
        {dict.policy.disclaimer}
      </div>

      <nav className="guide-footer" aria-label={dict.policy.title}>
        <a href="#privacy">{dict.privacyPage.title}</a>
        <a href="#terms">{dict.termsPage.title}</a>
      </nav>
      <PolicyDocument privacy={dict.privacyPage} terms={dict.termsPage} className="policy-page-document mt-5" />
    </main>
  );
}
