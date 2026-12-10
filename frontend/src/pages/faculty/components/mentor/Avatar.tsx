import { useState } from "react";

/** Round student photo that falls back to initials when the image is missing. */
export function Avatar({ src, name, className = "w-16 h-16" }: { src?: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  if (!src || failed) {
    return (
      <div className={`${className} rounded-full bg-[#511414]/10 text-[#511414] font-semibold flex items-center justify-center border-2 border-[#511414]/30 shrink-0`}>
        {initials || "?"}
      </div>
    );
  }
  return <img src={src} alt={name} onError={() => setFailed(true)} className={`${className} rounded-full object-cover border-2 border-[#511414]/30 bg-muted shrink-0`} />;
}
