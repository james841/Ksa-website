"use client";

import { File } from "@/components/ui/icons";

/**
 * Opens the browser's print dialogue, where every browser and phone offers
 * "Save as PDF". The page's print styles do the rest.
 */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-primary btn-sm">
      <File size={15} /> Save as PDF
    </button>
  );
}
