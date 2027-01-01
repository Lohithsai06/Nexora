"use client";

import React from "react";

export function NexoraLogo({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const boxSize =
    size === "lg" ? "w-11 h-11 text-2xl" : size === "sm" ? "w-8 h-8 text-base" : "w-9 h-9 text-lg";

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${boxSize} rounded-lg bg-[#1D5CE5] border-2 border-[#111111] shadow-[2px_2px_0px_#111111] flex items-center justify-center font-black text-white tracking-tight`}
      >
        N
      </div>
      <div className="leading-tight">
        <div className="font-black text-lg tracking-tight text-[#111111]">NEXORA</div>
        {size === "lg" && (
          <div className="text-[11px] font-semibold text-zinc-600">
            Offline Communication Platform
          </div>
        )}
      </div>
    </div>
  );
}
