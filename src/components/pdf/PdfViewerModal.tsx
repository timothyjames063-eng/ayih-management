import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileWarning,
  Loader2,
  Maximize2,
  Minimize2,
  Printer,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { PdfViewerSource } from '../../types';
import { getAuthHeaders } from '../../lib/api';

pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

export function PdfViewerModal({
  source,
  onClose,
}: {
  source: PdfViewerSource | null;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.15);
  const [fitMode, setFitMode] = useState<'custom' | 'width' | 'page'>('width');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const [blobBytes, setBlobBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    if (!source) {
      setPdfDoc(null);
      setBlobBytes(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setPageNum(1);
    setSearchMatches([]);
    setSearchQuery('');

    async function loadDocument() {
      try {
        let bytes: Uint8Array;
        if (source!.data) {
          bytes = source!.data;
        } else if (source!.url) {
          const resp = await fetch(source!.url, { headers: getAuthHeaders() });
          if (!resp.ok) {
            throw new Error(
              resp.status === 403
                ? 'Accès refusé à ce document PDF.'
                : 'Impossible de charger le document PDF.'
            );
          }
          bytes = new Uint8Array(await resp.arrayBuffer());
        } else {
          throw new Error('Aucune source PDF fournie.');
        }

        if (cancelled) return;
        setBlobBytes(bytes);
        const loadingTask = pdfjsLib.getDocument({ data: bytes.slice() });
        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : 'Le document ne peut pas être affiché dans le lecteur PDF.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadDocument();
    return () => {
      cancelled = true;
    };
  }, [source]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let renderTask: pdfjsLib.RenderTask | null = null;
    let cancelled = false;

    async function renderPage() {
      try {
        const page = await pdfDoc!.getPage(pageNum);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        let targetScale = scale;
        const containerWidth = containerRef.current?.clientWidth
          ? containerRef.current.clientWidth - 40
          : 760;
        const containerHeight = containerRef.current?.clientHeight
          ? containerRef.current.clientHeight - 40
          : 640;

        if (fitMode === 'width') {
          targetScale = Math.max(0.6, Math.min(2.4, containerWidth / baseViewport.width));
        } else if (fitMode === 'page') {
          targetScale = Math.max(
            0.5,
            Math.min(
              containerWidth / baseViewport.width,
              containerHeight / baseViewport.height
            )
          );
        }

        const viewport = page.getViewport({ scale: targetScale });
        const canvas = canvasRef.current!;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({ canvasContext: ctx, viewport, canvas });
        await renderTask.promise;
      } catch {
        // Ignore cancelled renders on page switch
      }
    }

    renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNum, scale, fitMode, fullscreen]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!pdfDoc || !searchQuery.trim()) {
      setSearchMatches([]);
      return;
    }
    setSearching(true);
    const q = searchQuery.trim().toLowerCase();
    const matchedPages: number[] = [];
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const textContent = await page.getTextContent();
      const fullText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .toLowerCase();
      if (fullText.includes(q)) {
        matchedPages.push(i);
      }
    }
    setSearchMatches(matchedPages);
    setActiveMatchIdx(0);
    if (matchedPages.length > 0) {
      setPageNum(matchedPages[0]);
    }
    setSearching(false);
  }

  function handleDownload() {
    if (!source?.canDownload || !blobBytes) return;
    const blob = new Blob([blobBytes.slice()], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = source.fileName || 'document-ayih.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handlePrint() {
    if (!source?.canDownload || !blobBytes) return;
    const blob = new Blob([blobBytes.slice()], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const frame = document.createElement('iframe');
    frame.style.display = 'none';
    frame.src = url;
    document.body.appendChild(frame);
    frame.onload = () => {
      frame.contentWindow?.print();
      setTimeout(() => {
        frame.remove();
        URL.revokeObjectURL(url);
      }, 2000);
    };
  }

  if (!source) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`flex flex-col overflow-hidden bg-slate-100 border border-slate-300 shadow-2xl ${
          fullscreen ? 'h-full w-full rounded-none' : 'h-[92vh] w-full max-w-6xl sm:rounded-xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
          <div className="min-w-0 flex-1">
            <h3 className="font-display text-sm font-bold text-[#0B2545] truncate">
              {source.title}
            </h3>
            <p className="text-[11px] text-slate-500">
              Lecteur PDF intégré · {source.canDownload ? 'Consultation et export autorisés' : 'Consultation seule (téléchargement restreint)'}
            </p>
          </div>

          {/* Search */}
          <form onSubmit={handleSearch} className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher dans le PDF..."
                className="h-8 w-40 sm:w-52 rounded-md border border-slate-200 pl-8 pr-2 text-xs focus:border-[#0B2545] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !pdfDoc}
              className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {searching ? '...' : 'Trouver'}
            </button>
            {searchMatches.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = (activeMatchIdx + 1) % searchMatches.length;
                  setActiveMatchIdx(next);
                  setPageNum(searchMatches[next]);
                }}
                className="h-8 rounded-md bg-[#0B2545]/10 px-2 text-xs font-medium text-[#0B2545] tabular-nums cursor-pointer"
              >
                {activeMatchIdx + 1}/{searchMatches.length} (p.{searchMatches[activeMatchIdx]})
              </button>
            )}
          </form>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              disabled={pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              title="Page précédente"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 text-xs font-medium text-slate-700 tabular-nums">
              {numPages > 0 ? `${pageNum} / ${numPages}` : '—'}
            </span>
            <button
              type="button"
              disabled={pageNum >= numPages}
              onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
              title="Page suivante"
            >
              <ChevronRight className="h-4 w-4" />
            </button>

            <div className="mx-1 h-5 w-px bg-slate-200" />

            <button
              type="button"
              onClick={() => {
                setFitMode('custom');
                setScale((s) => Math.max(0.5, s - 0.15));
              }}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Zoom arrière"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setFitMode('custom');
                setScale((s) => Math.min(2.6, s + 0.15));
              }}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Zoom avant"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setFitMode('width')}
              className={`h-8 rounded-md border px-2 text-xs font-medium cursor-pointer ${
                fitMode === 'width'
                  ? 'border-[#0B2545] bg-[#0B2545] text-white'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Largeur
            </button>
            <button
              type="button"
              onClick={() => setFitMode('page')}
              className={`h-8 rounded-md border px-2 text-xs font-medium cursor-pointer ${
                fitMode === 'page'
                  ? 'border-[#0B2545] bg-[#0B2545] text-white'
                  : 'border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              Page
            </button>

            {source.canDownload && (
              <>
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={!blobBytes}
                  className="flex h-8 items-center gap-1 rounded-md border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  title="Télécharger le PDF"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden md:inline">Télécharger</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={!blobBytes}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                  title="Imprimer"
                >
                  <Printer className="h-4 w-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              title="Plein écran"
            >
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
              title="Fermer le lecteur"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Viewport */}
        <div
          ref={containerRef}
          className="flex-1 overflow-auto p-4 sm:p-6 flex items-start justify-center bg-slate-200/70"
        >
          {loading && (
            <div className="my-auto flex flex-col items-center gap-2 text-slate-600">
              <Loader2 className="h-6 w-6 animate-spin text-[#0B2545]" />
              <span className="text-xs font-medium">Chargement du document PDF...</span>
            </div>
          )}
          {!loading && error && (
            <div className="my-auto max-w-md rounded-xl border border-red-200 bg-white p-6 text-center">
              <FileWarning className="mx-auto h-8 w-8 text-red-600" />
              <p className="mt-2 text-sm font-semibold text-slate-900">Affichage impossible</p>
              <p className="mt-1 text-xs text-slate-600">{error}</p>
            </div>
          )}
          {!loading && !error && (
            <div className="rounded-lg border border-slate-300 bg-white shadow-md">
              <canvas ref={canvasRef} className="block max-w-full" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
