import Image from "next/image";

export function JobArtwork({ src }: { src?: string }) {
  return (
    <div
      className={`job-artwork${src ? " job-artwork-photo" : ""}`}
      aria-hidden="true"
    >
      {src ? (
        <Image
          src={src}
          alt=""
          fill
          sizes="(max-width: 680px) 90vw, 384px"
          unoptimized
        />
      ) : (
        <div className="job-artwork-mark">
          <Image
            src="/brand/home-offer-365-logo.png"
            alt=""
            width={148}
            height={58}
          />
        </div>
      )}
    </div>
  );
}
