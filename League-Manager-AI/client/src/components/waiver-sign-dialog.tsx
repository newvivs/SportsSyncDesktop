import { useState, useEffect, useRef } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Check, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import type { Waiver, WaiverField } from "@shared/schema";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface WaiverSignDialogProps {
  waiver: Waiver;
  open: boolean;
  signName: string;
  onSignNameChange: (name: string) => void;
  onClose: () => void;
  onSign: () => void;
  isPending: boolean;
}

export function WaiverSignDialog({
  waiver,
  open,
  signName,
  onSignNameChange,
  onClose,
  onSign,
  isPending,
}: WaiverSignDialogProps) {
  const [fields, setFields] = useState<WaiverField[]>([]);
  const [numPages, setNumPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageWidth, setPageWidth] = useState(500);
  const containerRef = useRef<HTMLDivElement>(null);

  const isPdf = waiver.fileUrl?.toLowerCase().endsWith(".pdf");
  const hasFile = !!waiver.fileUrl;

  useEffect(() => {
    if (open && waiver.id) {
      fetch(`/api/waivers/${waiver.id}/fields`, { credentials: "include" })
        .then((res) => res.json())
        .then((data) => setFields(Array.isArray(data) ? data : []))
        .catch(() => setFields([]));
      setCurrentPage(1);
    }
  }, [open, waiver.id]);

  useEffect(() => {
    const updateWidth = () => {
      if (containerRef.current) {
        setPageWidth(Math.min(containerRef.current.clientWidth - 20, 600));
      }
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [open]);

  const currentPageFields = fields.filter((f) => f.pageNumber === currentPage);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className={hasFile ? "max-w-3xl max-h-[90vh] flex flex-col p-0" : "sm:max-w-lg"}>
        <DialogHeader className={hasFile ? "p-4 pb-2 border-b" : ""}>
          <DialogTitle>Sign Waiver: {waiver.title}</DialogTitle>
          <DialogDescription>
            {hasFile
              ? "Review the document below. Highlighted areas indicate where signatures or initials are required."
              : "Please read the waiver content and type your full name to sign."
            }
          </DialogDescription>
        </DialogHeader>

        {hasFile ? (
          <div
            ref={containerRef}
            className="flex-1 overflow-auto flex justify-center bg-muted/20 p-4"
            style={{ minHeight: "300px", maxHeight: "50vh" }}
          >
            <div className="relative inline-block">
              {isPdf ? (
                <Document
                  file={waiver.fileUrl}
                  onLoadSuccess={({ numPages: n }) => setNumPages(n)}
                  loading={
                    <div className="flex items-center justify-center h-64 w-full">
                      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                    </div>
                  }
                >
                  <Page pageNumber={currentPage} width={pageWidth} renderTextLayer={false} renderAnnotationLayer={false} />
                </Document>
              ) : (
                <img
                  src={waiver.fileUrl!}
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
        ) : (
          <ScrollArea className="h-[250px] w-full rounded-md border p-4 bg-muted/30">
            <div className="whitespace-pre-wrap text-sm">{waiver.content}</div>
          </ScrollArea>
        )}

        {waiver.content && hasFile && (
          <div className="px-4 py-2 border-t">
            <ScrollArea className="h-[80px] w-full rounded-md border p-3 bg-muted/30">
              <div className="whitespace-pre-wrap text-xs text-muted-foreground">{waiver.content}</div>
            </ScrollArea>
          </div>
        )}

        {isPdf && numPages > 1 && (
          <div className="flex items-center justify-center gap-3 px-4 py-1 border-t">
            <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setCurrentPage((p) => p - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm">Page {currentPage} of {numPages}</span>
            <Button variant="outline" size="sm" disabled={currentPage >= numPages} onClick={() => setCurrentPage((p) => p + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        <div className={hasFile ? "px-4 py-2 border-t space-y-2" : "space-y-2 mt-2"}>
          <Label>Type full name to sign *</Label>
          <Input
            value={signName}
            onChange={(e) => onSignNameChange(e.target.value)}
            placeholder="Full legal name"
          />
        </div>

        <DialogFooter className={hasFile ? "p-4 pt-2 border-t" : ""}>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={onSign} disabled={isPending || !signName.trim()}>
            {isPending ? (
              <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Signing...</>
            ) : (
              <><Check className="h-4 w-4 mr-2" />Sign Waiver</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
