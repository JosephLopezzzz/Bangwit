import { Fish } from "lucide-react";
import Image from "next/image";
import { type ReactNode, useState } from "react";
import type { GuideSketch, SpeciesImageRecord } from "@/lib/species-images";

export type SpeciesImageLabels = {
  unavailable: string;
  source: string;
  creator: string;
  license: string;
  identification: string;
};

type SpeciesImageProps = {
  image: SpeciesImageRecord | GuideSketch | null | undefined;
  labels: SpeciesImageLabels;
  fil?: boolean;
  thumbnail?: boolean;
  sizes?: string;
  className?: string;
  creditSummary?: string;
};

function isAllowedLocalImage(image: SpeciesImageRecord | GuideSketch): boolean {
  return (
    (image.kind === "sketch" || image.rights.status === "cleared") &&
    image.src.startsWith("/assets/species/") &&
    !image.src.includes("..") &&
    /\.(?:avif|jpe?g|png|webp)$/i.test(image.src)
  );
}

function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  );
}

/**
 * A field-guide image slot. Images are same-origin, rights-cleared entries
 * from the species image registry; missing or uncleared items never get a
 * generic picture passed off as the taxon.
 */
export function SpeciesImage({
  image,
  labels,
  sizes = "(max-width: 640px) 100vw, 480px",
  className,
  fil = false,
  thumbnail = false,
  creditSummary,
}: SpeciesImageProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const registeredImage = image && isAllowedLocalImage(image) ? image : null;
  const src = thumbnail && registeredImage?.thumb ? registeredImage.thumb : registeredImage?.src;
  const allowedImage = src === failedSource ? null : registeredImage;
  const illustration = allowedImage?.kind === "plate" || allowedImage?.kind === "sketch";
  const summary = illustration ? (fil ? "Guhit" : "Illustration") : creditSummary;
  const figureClassName = ["species-image", className].filter(Boolean).join(" ");

  const credits = thumbnail ? null : allowedImage?.kind === "sketch" ? (
    <div className="species-image__credits">
      <p>
        {fil
          ? "Guhit ng Bangwit. Tinataya lang ang kulay at hugis."
          : "Bangwit illustration. Colors and proportions are approximate."}
      </p>
      <ExternalLink href={allowedImage.url}>{allowedImage.reference}</ExternalLink>
    </div>
  ) : allowedImage ? (
    <dl className="species-image__credits">
      <div>
        <dt>{illustration ? (fil ? "Orihinal na guhit" : "Original drawing") : labels.source}</dt>
        <dd>
          <ExternalLink href={allowedImage.media.sourceUrl}>{allowedImage.media.title}</ExternalLink>
        </dd>
      </div>
      {allowedImage.media.creator && (
        <div>
          <dt>{labels.creator}</dt>
          <dd>{allowedImage.media.creator}</dd>
        </div>
      )}
      <div>
        <dt>{labels.license}</dt>
        <dd>
          {allowedImage.rights.url ? (
            <ExternalLink href={allowedImage.rights.url}>{allowedImage.rights.label}</ExternalLink>
          ) : (
            allowedImage.rights.label
          )}
        </dd>
      </div>
      <div>
        <dt>{illustration ? labels.source : labels.identification}</dt>
        <dd>
          <ExternalLink href={allowedImage.identification.sourceUrl}>
            {allowedImage.identification.sourceTitle}
          </ExternalLink>
        </dd>
      </div>
    </dl>
  ) : null;

  return (
    <figure className={figureClassName} data-media={allowedImage ? (allowedImage.kind ?? "photo") : undefined}>
      <div className="species-image__frame">
        {allowedImage && src ? (
          <Image
            src={src}
            alt={thumbnail ? "" : allowedImage.alt}
            width={960}
            height={720}
            sizes={sizes}
            loading="lazy"
            unoptimized
            className="species-image__asset"
            onError={() => setFailedSource(src)}
          />
        ) : (
          <div className="species-image__fallback">
            <Fish aria-hidden="true" size={30} strokeWidth={1.6} />
          </div>
        )}
      </div>
      <figcaption className="species-image__caption">
        {thumbnail ? (
          illustration ? (
            summary
          ) : null
        ) : allowedImage ? (
          summary ? (
            <details>
              <summary>{summary}</summary>
              {credits}
            </details>
          ) : (
            credits
          )
        ) : (
          <p>{labels.unavailable}</p>
        )}
      </figcaption>
    </figure>
  );
}
