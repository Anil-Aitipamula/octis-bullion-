/**
 * Gold Shop printTaxInvoice — A4 iframe blob print (no browser URL chrome).
 * Source: Gold-Shop-Management-System/frontend/lib/printTaxInvoice.js
 */
import {
  PRINT_PAGE_WIDTH,
  DEFAULT_BILL_PRINT_MARGINS,
  buildTaxInvoicePrintCss,
  type BillPrintMargins,
} from "@/shared/print/bill-print-css";

const PRINT_IFRAME_OFFSCREEN_STYLE = [
  "position:absolute",
  "left:-9999px",
  "top:0",
  `width:${PRINT_PAGE_WIDTH}`,
  "height:auto",
  "border:0",
  "margin:0",
  "padding:0",
  "opacity:0",
  "pointer-events:none",
  "overflow:visible",
].join(";");

const PRINT_IFRAME_ACTIVE_STYLE = [
  "position:fixed",
  "left:0",
  "top:0",
  `width:${PRINT_PAGE_WIDTH}`,
  "border:0",
  "margin:0",
  "padding:0",
  "opacity:0",
  "pointer-events:none",
  "overflow:visible",
  "z-index:-1",
].join(";");

let reusablePrintFrame: HTMLIFrameElement | null = null;

function getPrintFrame(title: string): HTMLIFrameElement {
  if (reusablePrintFrame?.parentNode) {
    reusablePrintFrame.setAttribute("title", title);
    return reusablePrintFrame;
  }
  reusablePrintFrame = document.createElement("iframe");
  reusablePrintFrame.setAttribute("style", PRINT_IFRAME_OFFSCREEN_STYLE);
  reusablePrintFrame.setAttribute("title", title);
  document.body.appendChild(reusablePrintFrame);
  return reusablePrintFrame;
}

function buildPrintDocumentHtml(
  rootElement: HTMLElement,
  margins: BillPrintMargins = DEFAULT_BILL_PRINT_MARGINS,
): string {
  const clone = rootElement.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("style").forEach((el) => el.remove());
  clone.querySelectorAll(".no-print").forEach((el) => el.remove());

  const wrapper = document.createElement("div");
  wrapper.className = "tax-invoice-print-document";
  wrapper.appendChild(clone);
  const printCss = buildTaxInvoicePrintCss(margins);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=794, initial-scale=1" />
  <title>\u00a0</title>
  <style>${printCss}</style>
</head>
<body>${wrapper.outerHTML}</body>
</html>`;
}

export function printHtmlBlob(
  html: string,
  { onAfterPrint, frameTitle = "Print" }: { onAfterPrint?: () => void; frameTitle?: string } = {},
): boolean {
  if (typeof window === "undefined" || !html) {
    onAfterPrint?.();
    return false;
  }

  let docHtml = String(html);
  if (/<title[\s>]/i.test(docHtml)) {
    docHtml = docHtml.replace(/<title[^>]*>[\s\S]*?<\/title>/i, "<title>\u00a0</title>");
  } else if (/<\/head>/i.test(docHtml)) {
    docHtml = docHtml.replace(/<\/head>/i, "<title>\u00a0</title></head>");
  }
  if (!/@page\s*\{[^}]*margin\s*:\s*0/i.test(docHtml)) {
    const pageRule = "<style>@page{margin:0!important}</style>";
    docHtml = /<\/head>/i.test(docHtml)
      ? docHtml.replace(/<\/head>/i, `${pageRule}</head>`)
      : `${pageRule}${docHtml}`;
  }

  const iframe = getPrintFrame(frameTitle);
  const blob = new Blob([docHtml], { type: "text/html;charset=utf-8" });
  const blobUrl = URL.createObjectURL(blob);

  let finished = false;
  const cleanup = () => {
    try {
      iframe.contentWindow?.removeEventListener("afterprint", cleanup);
    } catch {
      /* ignore */
    }
    iframe.removeEventListener("load", onLoad);
    iframe.setAttribute("style", PRINT_IFRAME_OFFSCREEN_STYLE);
    iframe.style.height = "auto";
    try {
      iframe.removeAttribute("src");
    } catch {
      /* ignore */
    }
    URL.revokeObjectURL(blobUrl);
    if (finished) return;
    finished = true;
    onAfterPrint?.();
  };

  const onLoad = () => {
    iframe.removeEventListener("load", onLoad);
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument;
    if (!win || !doc) {
      cleanup();
      return;
    }
    try {
      win.addEventListener("afterprint", cleanup, { once: true });
      setTimeout(() => {
        if (!finished) cleanup();
      }, 120000);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          try {
            const heightPx = Math.max(
              doc.documentElement.scrollHeight,
              doc.body.scrollHeight,
              1123,
            );
            iframe.setAttribute("style", PRINT_IFRAME_ACTIVE_STYLE);
            iframe.style.width = PRINT_PAGE_WIDTH;
            iframe.style.height = `${heightPx}px`;
            win.focus();
            win.print();
          } catch (err) {
            console.error("printHtmlBlob failed:", err);
            cleanup();
          }
        });
      });
    } catch (err) {
      console.error("printHtmlBlob failed:", err);
      cleanup();
    }
  };

  iframe.addEventListener("load", onLoad);
  iframe.src = blobUrl;
  return true;
}

/** Print Gold Shop TaxInvoice / voucher root via hidden A4 iframe. */
export function printTaxInvoice(
  rootElement: HTMLElement | null,
  title = "Payment Voucher",
  options?: { onAfterPrint?: () => void },
): boolean {
  if (!rootElement) {
    console.warn("printTaxInvoice: print root element not found");
    options?.onAfterPrint?.();
    return false;
  }
  const docHtml = buildPrintDocumentHtml(rootElement);
  return printHtmlBlob(docHtml, {
    onAfterPrint: options?.onAfterPrint,
    frameTitle: title || "Print",
  });
}
