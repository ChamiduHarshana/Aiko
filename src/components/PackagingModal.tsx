import { useEffect, useState } from "react";
import { Check, Copy, Download, Package, X } from "lucide-react";

interface PackagingFile {
  name: string;
  language: string;
  content: string;
}

interface PackagingModalProps {
  open: boolean;
  onClose: () => void;
}

export function PackagingModal({ open, onClose }: PackagingModalProps) {
  const [command, setCommand] = useState("");
  const [files, setFiles] = useState<PackagingFile[]>([]);
  const [activeFile, setActiveFile] = useState<string>("app.py");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    fetch("/api/packaging")
      .then((r) => r.json())
      .then((data) => {
        setCommand(data.pyinstaller_command || "");
        setFiles(data.files || []);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  const selected = files.find((f) => f.name === activeFile) || files[0];

  function copyText(id: string, value: string) {
    navigator.clipboard.writeText(value).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1400);
    });
  }

  function downloadFile(file: PackagingFile) {
    const blob = new Blob([file.content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name.split("/").pop() || file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070913]/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="packaging-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ios-glass-strong flex max-h-[88vh] w-full max-w-4xl flex-col rounded-[24px] p-5 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-lg border border-[rgba(56,189,248,0.3)] bg-[rgba(56,189,248,0.1)] text-[#38bdf8]">
              <Package className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="packaging-modal-title"
                className="text-base font-semibold text-[#f8fafc]"
              >
                Windows .exe Packaging & Source Files
              </h2>
              <p className="text-xs text-[#94a3b8]">
                PyInstaller one-file build with sys._MEIPASS asset resolution
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close packaging modal"
            className="grid h-8 w-8 place-items-center rounded-lg text-[#94a3b8] transition hover:bg-white/10 hover:text-[#f8fafc]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 rounded-xl border border-white/10 bg-[#0b0e17] p-3">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#cbd5e1]">
              PyInstaller Build Command (Windows)
            </span>
            <button
              type="button"
              onClick={() => copyText("cmd", command)}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[rgba(255,255,255,0.06)] px-2.5 py-1 text-xs text-[#cbd5e1] transition hover:border-[#38bdf8] hover:text-[#f8fafc]"
            >
              {copiedId === "cmd" ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
          <pre className="font-mono-tabular overflow-x-auto text-xs text-[#38bdf8]">
            {command}
          </pre>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {files.map((file) => (
            <button
              key={file.name}
              type="button"
              onClick={() => setActiveFile(file.name)}
              className={`font-mono-tabular rounded-lg border px-3 py-1.5 text-xs transition ${
                selected?.name === file.name
                  ? "border-[#ff85b3]/50 bg-[#ff85b3]/15 text-[#f8fafc]"
                  : "border-white/10 bg-[rgba(255,255,255,0.04)] text-[#94a3b8] hover:text-[#f8fafc]"
              }`}
            >
              {file.name}
            </button>
          ))}
        </div>

        {selected && (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-white/10 bg-[#0b0e17]">
            <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
              <span className="font-mono-tabular text-xs text-[#cbd5e1]">
                {selected.name}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(selected.name, selected.content)}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[rgba(255,255,255,0.06)] px-2.5 py-1 text-xs text-[#cbd5e1] hover:border-[#38bdf8] hover:text-[#f8fafc]"
                >
                  {copiedId === selected.name ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => downloadFile(selected)}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[rgba(255,255,255,0.06)] px-2.5 py-1 text-xs text-[#cbd5e1] hover:border-[#ff85b3] hover:text-[#f8fafc]"
                >
                  <Download className="h-3 w-3" />
                  <span>Download</span>
                </button>
              </div>
            </div>
            <pre className="aiko-scroll font-mono-tabular flex-1 overflow-auto p-3.5 text-xs leading-relaxed text-[#cbd5e1]">
              {selected.content}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
