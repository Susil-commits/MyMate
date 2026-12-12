import React from "react";
import { resolveAssetUrl } from "../utils/constants";

export interface AvatarProps {
  src?: string | { url?: string };
  name?: string;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

export default function Avatar({
  src,
  name = "",
  size = "md",
  className = "",
}: AvatarProps): React.ReactElement {
  const sizes: Record<string, string> = {
    sm: "w-8 h-8 text-xs rounded-lg",
    md: "w-11 h-11 text-sm rounded-xl",
    lg: "w-16 h-16 text-lg rounded-xl",
    xl: "w-24 h-24 text-2xl rounded-2xl",
  };
  const sizeClass = sizes[size] || sizes.md;
  const url = resolveAssetUrl(src);

  if (url) {
    return (
      <img
        src={url}
        alt={name}
        loading="lazy"
        className={`${sizeClass} object-cover border border-slate-200 dark:border-slate-700 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} bg-slate-900 dark:bg-blue-600 flex items-center justify-center text-white font-bold select-none ${className}`}
    >
      {(name.trim().charAt(0) || "?").toUpperCase()}
    </div>
  );
}
