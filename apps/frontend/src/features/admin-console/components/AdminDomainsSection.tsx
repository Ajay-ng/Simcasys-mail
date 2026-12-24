"use client";

import React from "react";
import type { DomainRow } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function AdminDomainsSection({
  domains,
  onRecheckDns,
}: {
  domains: DomainRow[];
  onRecheckDns: (domainId: string) => Promise<void>;
}) {
  return (
    <div className="space-y-4">
      <div className="border-t border-border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Domain</TableHead>
              <TableHead>Ownership</TableHead>
              <TableHead>MX</TableHead>
              <TableHead>SPF</TableHead>
              <TableHead>DKIM</TableHead>
              <TableHead>DMARC</TableHead>
              <TableHead className="text-right">Diagnostics</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {domains.map((d) => (
              <TableRow key={d.id}>
                <TableCell className="font-semibold">
                  {d.domain_name} {d.is_primary ? "(Primary)" : ""}
                </TableCell>
                <TableCell>
                  <Badge variant={d.ownership_verified_at ? "success" : "warning"}>
                    {d.ownership_verified_at ? "Verified" : "Pending"}
                  </Badge>
                </TableCell>
                <TableCell>{d.mx_ready ? "Ready" : "Pending"}</TableCell>
                <TableCell>{d.spf_ready ? "Ready" : "Pending"}</TableCell>
                <TableCell>{d.dkim_ready ? "Ready" : "Pending"}</TableCell>
                <TableCell>{d.dmarc_ready ? "Ready" : "Optional"}</TableCell>
                <TableCell className="text-right">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void onRecheckDns(d.id)}
                  >
                    Check DNS Health
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
