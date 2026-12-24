"use client";

import React from "react";
import { Card } from "@/components/ui/card";

export function AdminStatCard({
  label,
  value,
  accentClassName = "text-foreground",
  borderClassName = "",
  onClick,
}: {
  label: string;
  value: string | number;
  accentClassName?: string;
  borderClassName?: string;
  onClick?: () => void;
}) {
  return (
    <Card
      onClick={onClick}
      className={`p-5 transition-colors ${onClick ? "cursor-pointer hover:bg-secondary/40" : ""} ${borderClassName}`}
    >
      <p className="text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className={`mt-1.5 text-[24px] font-bold ${accentClassName}`}>{value}</p>
    </Card>
  );
}
