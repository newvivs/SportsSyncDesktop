import { useState, useRef, useCallback, useEffect } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { PenLine, Type, Trash2, Save, ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import type { WaiverField } from "@shared/schema";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface FieldPlacement {
  id?: number;
  fieldType: "signature" | "initial";
  pageNumber: number;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
  label: string | null;
  required: boolean;
}

interface WaiverAnnotatorProps {
  waiverId: number;
  fileUrl: string;
  existingFields: WaiverField[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (fields: FieldPlacement[]) => Promise<void>;
}

export function WaiverAnnotator({
  waiverId,
  fileUrl,
  existingFields,
  open,
  onOpenChange,
  onSave,
}: WaiverAnnotatorProps) {
  const { toast } = useToast();
  const [numPages, setNumPages] = useState<number>(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [fields, setFields] = useState<FieldPlacement[]>([]);
  const [activeTool, setActiveTool] = useState<"signature" | "initial" | null>(null);
  const [saving, setSaving] = useState(false);
  const [pageWidth, setPageWidth] = useState(600);
  const containerRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

  const isPdf = fileUrl.toLowerCase().endsWith(".pdf");

  useEffect(() => {
    if (open && existingFields.length > 0) {
      setFields(
        existingFields.map((f) => ({
          id: f.id,
          fieldType: f.fieldType as "signature" | "initial",
          pageNumber: f.pageNumber,
          xPercent: f.xPercent,
          yPercent: f.yPercent,
          widthPercent: f.widthPercent,
          heightPercent: f.heightPercent,
          label: f.label,
          required: f.required,
        }))
      );
    } else if (open) {
      setFields([]);
    }
    setCurrentPage(1);
  }, [open, existingFields]);

  useEffect(() => {
    const updateWidth = () => {
      if (containerRef.current) {
        const w = containerRef.current.clientWidth;
        setPageWidth(Math.min(w - 20, 800));
      }
    };
    updateWidth();
    window.addEventListener("resize", updateWidth);
    return () => window.removeEventListener("resize", updateWidth);
  }, [open]);

  const onDocumentLoadSuccess = useCallback(({ numPages: n }: { numPages: number }) => {
    setNumPages(n);
  }, []);

  const handleOverlayClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!activeTool || !overlayRef.current) return;
      const rect = overlayRef.current.getBoundingClientRect();
      const defaultWidth = activeTool === "signature" ? 20 : 12;
      const defaultHeight = activeTool === "signature" ? 6 : 5;
      const xPercent = ((e.clientX - rect.left) / rect.width) * 100;
      const yPercent = ((e.clientY - rect.top) / rect.height) * 100;

      const clampedX = Math.max(0, Math.min(xPercent - defaultWidth / 2, 100 - defaultWidth));
      const clampedY = Math.max(0, Math.min(yPercent - defaultHeight / 2, 100 - defaultHeight));

      setFields((prev) => [
        ...prev,
        {
          fieldType: activeTool,
          pageNumber: currentPage,
          xPercent: clampedX,
          yPercent: clampedY,
          widthPercent: defaultWidth,
          heightPercent: defaultHeight,
          label: activeTool === "signature" ? "Sign Here" : "Initial Here",
          required: true,
        },
      ]);
      setActiveTool(null);
    },
    [activeTool, currentPage]
  );

  const handleFieldMouseDown = useCallback(
    (e: React.MouseEvent, index: number) => {
      e.stopPropagation();
      if (!overlayRef.current) return;
      const rect = overlayRef.current.getBoundingClientRect();
      const field = fields[index];
      const fieldX = (field.xPercent / 100) * rect.width;
      const fieldY = (field.yPercent / 100) * rect.height;
      setDragging(index);
      setDragOffset({
        x: e.clientX - rect.left - fieldX,
        y: e.clientY - rect.top - fieldY,
      });
    },
    [fields]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (dragging === null || !overlayRef.current) return;
      const rect = overlayRef.current.getBoundingClientRect();
      const field = fields[dragging];
      let newX = ((e.clientX - rect.left - dragOffset.x) / rect.width) * 100;
      let newY = ((e.clientY - rect.top - dragOffset.y) / rect.height) * 100;
      newX = Math.max(0, Math.min(newX, 100 - field.widthPercent));
      newY = Math.max(0, Math.min(newY, 100 - field.heightPercent));
      setFields((prev) =>
        prev.map((f, i) => (i === dragging ? { ...f, xPercent: newX, yPercent: newY } : f))
      );
    },
    [dragging, dragOffset, fields]
  );

  const handleMouseUp = useCallback(() => {
    setDragging(null);
  }, []);

  const removeField = useCallback((index: number) => {
    setFields((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(fields);
      toast({ title: "Fields saved", description: `${fields.length} field(s) saved to this waiver.` });
      onOpenChange(false);
    } catch {
      toast({ title: "Error", description: "Failed to save fields.", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const currentPageFields = fields.filter((f) => f.pageNumber === currentPage);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-0">
        <DialogHeader className="p-4 pb-2 border-b">
          <DialogTitle>Annotate Waiver Document</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Click a tool below, then click on the document to place a field. Drag fields to reposition.
          </p>
        </DialogHeader>

        <div className="flex items-center gap-2 px-4 py-2 border-b bg-muted/30">
          <Button
            variant={activeTool === "signature" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTool(activeTool === "signature" ? null : "signature")}
          >
            <PenLine className="mr-1 h-4 w-4" />
            Signature Field
          </Button>
          <Button
            variant={activeTool === "initial" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTool(activeTool === "initial" ? null : "initial")}
          >
            <Type className="mr-1 h-4 w-4" />
            Initial Field
          </Button>
          <div className="flex-1" />
          <Badge variant="secondary">
            {fields.length} field{fields.length !== 1 ? "s" : ""} total
          </Badge>
        </div>

        <div
          ref={containerRef}
          className="flex-1 overflow-auto p-4 flex justify-center bg-muted/20"
          style={{ minHeight: "400px" }}
        >
          <div
            className="relative inline-block"
            style={{ cursor: activeTool ? "crosshair" : "default" }}
          >
            {isPdf ? (
              <Document file={fileUrl} onLoadSuccess={onDocumentLoadSuccess} loading={
                <div className="flex items-center justify-center h-96 w-full">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              }>
                <Page pageNumber={currentPage} width={pageWidth} renderTextLayer={false} renderAnnotationLayer={false} />
              </Document>
            ) : (
              <img
                src={fileUrl}
                alt="Waiver document"
                style={{ width: pageWidth, maxWidth: "100%" }}
                className="block"
                draggable={false}
              />
            )}

            <div
              ref={overlayRef}
              className="absolute inset-0"
              onClick={handleOverlayClick}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              style={{ zIndex: 10 }}
            >
              {currentPageFields.map((field, idx) => {
                const globalIdx = fields.indexOf(field);
                return (
                  <div
                    key={globalIdx}
                    className={`absolute border-2 rounded flex items-center justify-between px-1 select-none ${
                      field.fieldType === "signature"
                        ? "border-blue-500 bg-blue-500/15"
                        : "border-amber-500 bg-amber-500/15"
                    } ${dragging === globalIdx ? "ring-2 ring-primary" : ""}`}
                    style={{
                      left: `${field.xPercent}%`,
                      top: `${field.yPercent}%`,
                      width: `${field.widthPercent}%`,
                      height: `${field.heightPercent}%`,
                      cursor: dragging === globalIdx ? "grabbing" : "grab",
                    }}
                    onMouseDown={(e) => handleFieldMouseDown(e, globalIdx)}
                  >
                    <span className="text-xs font-medium truncate" style={{
                      color: field.fieldType === "signature" ? "#3b82f6" : "#f59e0b",
                      fontSize: "10px",
                    }}>
                      {field.fieldType === "signature" ? "✍ Sign" : "✎ Initial"}
                    </span>
                    <button
                      className="ml-1 p-0.5 rounded hover:bg-destructive/20 flex-shrink-0"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeField(globalIdx);
                      }}
                    >
                      <X className="h-3 w-3 text-destructive" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {isPdf && numPages > 1 && (
          <div className="flex items-center justify-center gap-3 px-4 py-2 border-t">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => p - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm">
              Page {currentPage} of {numPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= numPages}
              onClick={() => setCurrentPage((p) => p + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        <DialogFooter className="p-4 pt-2 border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            <Save className="mr-2 h-4 w-4" />
            Save Fields
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
