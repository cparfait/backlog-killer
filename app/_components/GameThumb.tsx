"use client";

// Vignette servie directement par le CDN Steam. Volontairement hors de
// next/image : une bibliothèque compte des milliers de jeux, et les faire
// tous passer par l'optimiseur chargerait le serveur pour rien.
export function GameThumb({
  appid,
  name,
  className,
  variant = "capsule_sm_120",
}: {
  appid: number;
  name: string;
  className: string;
  variant?: "capsule_sm_120" | "header";
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/${variant}.jpg`}
      alt={name}
      loading="lazy"
      className={className}
      // Les jeux récents n'ont plus d'image à cette adresse. On garde la
      // place pour ne pas décaler la mise en page.
      onError={(e) => {
        e.currentTarget.style.visibility = "hidden";
      }}
    />
  );
}
