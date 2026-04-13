import { useState, useEffect, useRef } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import type { Waiver, WaiverField } from "@shared/schema";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface WaiverDocumentViewerProps {
  waiver: Waiver;
}

export function WaiverDocumentViewer({ waiver }: WaiverDocumentViewerProps) {
  const [fields, setFields] = useState<WaiverField[]>([]);
  const [numPages, setNumPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageWidth, setPageWidth] = useState(500);
  const containerRef = useRef<HTMLDivElement>(null);

  const isPdf = waiver.fileUrl?.toLowerCase().endsWith(".pdf");

  useEffect(() => {
    if (waiver.fileUrl && waiver.id) {
      fetch(`/api/waivers/${waiver.id}/fields`, { credentials: "include" })
        .then((res) => res.json())
        .then((data) => setFields(Array.isArray(data) ? data : []))
        .catch(() => setFields([]));
      setCurrentPage(1);
    }
  }, [waiver.id, waiver.fileUrl]);

  useEffect(() => {
    const updateWidth = () => {
      if (containerRef.current) {
        setPageWidth(Math.min(containerRef.current.clientWidth - 20, 580));
      }
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, []);

  if (!waiver.fileUrl) {
    return (
      <ScrollArea className="h-[300px] w-full rounded-md border p-4 bg-muted/30">
        <div className="whitespace-pre-wrap text-sm">{waiver.content}</div>
      </ScrollArea>
    );
  }

  const currentPageFields = fields.filter((f) => f.pageNumber === currentPage);

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className="overflow-auto flex justify-center bg-muted/20 rounded-md border"
        style={{ maxHeight: "350px" }}
      >
        <div className="relative inline-block">
          {isPdf ? (
            <Document
              file={waiver.fileUrl}
              onLoadSuccess={({ numPages: n }) => setNumPages(n)}
              loading={
                <div className="flex items-center justify-center h-48 w-full">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              }
            >
              <Page pageNumber={currentPage} width={pageWidth} renderTextLayer={false} renderAnnotationLayer={false} />
            </Document>
          ) : (
            <img
              src={waiver.fileUrl}
              alt="Waiver document"
              style={{ width: pageWidth, maxWidth: "100%" }}
              className="block"
              draggable={false}
            />
          )}

          <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 10 }}>
            {currentPageFields.map((field) => (
              <div
                key={field.id}
                className={`absolute border-2 rounded flex items-center justify-center ${
                  field.fieldType === "signature"
                    ? "border-blue-500 bg-blue-500/10"
                    : "border-amber-500 bg-amber-500/10"
                }`}
                style={{
                  left: `${field.xPercent}%`,
                  top: `${field.yPercent}%`,
                  width: `${field.widthPercent}%`,
                  height: `${field.heightPercent}%`,
                }}
              >
                <span className="text-xs font-medium opacity-70" style={{
                  color: field.fieldType === "signature" ? "#3b82f6" : "#f59e0b",
                  fontSize: "9px",
                }}>
                  {field.fieldType === "signature" ? "✍ Sign Here" : "✎ Initial Here"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {isPdf && numPages > 1 && (
        <div className="flex items-center justify-center gap-3 py-1">
          <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setCurrentPage((p) => p - 1)}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-xs text-muted-foreground">Page {currentPage} of {numPages}</span>
          <Button variant="outline" size="sm" disabled={currentPage >= numPages} onClick={() => setCurrentPage((p) => p + 1)}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      )}

      {waiver.content && (
        <ScrollArea className="h-[80px] w-full rounded-md border p-3 bg-muted/30">
          <div className="whitespace-pre-wrap text-xs text-muted-foreground">{waiver.content}</div>
        </ScrollArea>
      )}
    </div>
  );
}
