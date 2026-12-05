import React, { useState } from 'react';
import { Landmark } from 'lucide-react';

export default function BrandLogo({
  className = 'w-10 h-10',
  alt = 'Bhuarjan Portal Logo',
}) {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return (
      <div
        className={`rounded-lg bg-[#1E3A8A] text-white flex items-center justify-center shrink-0 ${className}`}
        aria-label={alt}
      >
        <Landmark className="w-1/2 h-1/2" />
      </div>
    );
  }

  return (
    <img
      src="/bhuarjan-logo.png"
      alt={alt}
      onError={() => setImgError(true)}
      draggable={false}
      className={`object-contain rounded-lg shrink-0 select-none ${className}`}
    />
  );
}
