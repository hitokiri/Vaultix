import { useEffect } from "react";
import { X } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useI18n } from "../lib/i18n";
import manualEs from "@docs/MANUAL-USUARIO.md?raw";
import manualEn from "@docs/MANUAL-USUARIO-EN.md?raw";

// Las imágenes del manual se bundlean con ?url; el markdown las referencia
// con rutas relativas (img/archivo.png) que solo funcionan en GitHub, así que
// se remapean por nombre de archivo al momento de renderizar.
const docImages = import.meta.glob("@docs/img/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const imageByFileName: Record<string, string> = Object.fromEntries(
  Object.entries(docImages).map(([path, url]) => [path.split("/").pop() ?? path, url]),
);

function fileNameOf(url: string): string {
  return url.split("/").pop() ?? "";
}

interface DocsModalProps {
  onClose: () => void;
}

export function DocsModal({ onClose }: DocsModalProps) {
  const { t, lang } = useI18n();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal modal-wide" role="dialog" aria-modal="true" aria-labelledby="docs-title">
        <div className="modal-header">
          <div>
            <span className="eyebrow">Vaultix</span>
            <h2 id="docs-title">{t("Documentación")}</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={t("Cerrar")}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body docs-body">
          <div className="markdown-body">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              urlTransform={(url, key) => {
                if (key === "href") return /^https?:\/\//i.test(url) ? url : null;
                if (key === "src") return imageByFileName[fileNameOf(url)] ? url : null;
                return url;
              }}
              components={{
                img: (props) => (
                  <img {...props} src={imageByFileName[fileNameOf(props.src ?? "")] ?? props.src} />
                ),
              }}
            >
              {lang === "en" ? manualEn : manualEs}
            </ReactMarkdown>
          </div>
        </div>
      </div>
    </div>
  );
}