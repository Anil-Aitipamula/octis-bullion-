/**
 * Gold Shop Management System — A4 tax-invoice / voucher print CSS.
 * Source: frontend/lib/printTaxInvoice.js (DEFAULT_BILL_PRINT_MARGINS + layout).
 */

export const PRINT_PAGE_WIDTH = "210mm";

export const DEFAULT_BILL_PRINT_MARGINS = Object.freeze({
  header: "45mm",
  footer: "20mm",
  sideLeft: "8mm",
  sideRight: "10mm",
});

export type BillPrintMargins = {
  header: string;
  footer: string;
  sideLeft: string;
  sideRight: string;
};

export function buildBillPrintPagePadding(
  margins: BillPrintMargins = DEFAULT_BILL_PRINT_MARGINS,
): string {
  return `${margins.header} ${margins.sideRight} ${margins.footer} ${margins.sideLeft}`;
}

export function billPrintMarginCssVars(
  margins: BillPrintMargins = DEFAULT_BILL_PRINT_MARGINS,
): Record<string, string> {
  return {
    "--bill-print-header-margin": margins.header,
    "--bill-print-footer-margin": margins.footer,
    "--bill-print-side-margin-left": margins.sideLeft,
    "--bill-print-side-margin-right": margins.sideRight,
    "--bill-print-side-margin": margins.sideRight,
  };
}

export const BILL_PRINT_PAGE_RULE = `@page {
  size: 210mm 297mm portrait;
  margin: 0 !important;
}
@page {
  margin: 0 !important;
}`;

export const BILL_PRINT_PAGE_SHEET_CSS = `
  html, body,
  .tax-invoice-print-document,
  .tax-invoice-print-root,
  .tax-invoice-bill,
  .bill-sheet {
    width: ${PRINT_PAGE_WIDTH} !important;
    max-width: ${PRINT_PAGE_WIDTH} !important;
    margin: 0 !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
    padding: 0 !important;
    position: relative !important;
    left: 0 !important;
    transform: none !important;
  }
`;

export function buildBillPrintLetterheadCss(
  margins: BillPrintMargins = DEFAULT_BILL_PRINT_MARGINS,
): string {
  const padding = buildBillPrintPagePadding(margins);
  return `
  .bill-page-front {
    width: ${PRINT_PAGE_WIDTH} !important;
    max-width: ${PRINT_PAGE_WIDTH} !important;
    margin: 0 !important;
    margin-left: 0 !important;
    margin-right: 0 !important;
    padding: ${padding} !important;
    box-sizing: border-box !important;
  }
`;
}

export const BILL_PRINT_LAYOUT_CSS = `
  .main-invoice-box {
    border: 1px solid #000 !important;
  }
  .main-invoice-box > table th:first-child,
  .main-invoice-box > table td:first-child {
    border-left: none !important;
  }
  .main-invoice-box > table th:last-child,
  .main-invoice-box > table td:last-child {
    border-right: none !important;
  }
  .main-invoice-box > table.bill-items-table tbody tr:last-child td,
  .main-invoice-box > table.bill-items-table tbody tr:last-child th {
    border-bottom: none !important;
  }
  .bill-summary-section {
    border-top: 1px solid #000;
    border-bottom: 1px solid #000;
  }
  .bill-summary-section .bill-summary-line {
    border-top: 1px solid #000;
    border-bottom: none !important;
  }
  .bill-summary-section .bill-summary-line:first-child {
    border-top: none;
  }
  .bill-section-divider {
    border-top: 1px solid #000;
  }
`;

export function buildTaxInvoicePrintCss(
  margins: BillPrintMargins = DEFAULT_BILL_PRINT_MARGINS,
): string {
  return `
  ${BILL_PRINT_PAGE_RULE}
  * {
    box-sizing: border-box;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #fff;
    color: #000;
    font-family: Arial, Helvetica, "Segoe UI", sans-serif;
    font-size: 12px;
    overflow: visible !important;
  }
  ${BILL_PRINT_PAGE_SHEET_CSS}
  ${buildBillPrintLetterheadCss(margins)}
  .tax-invoice-bill,
  .tax-invoice-bill * {
    color: #000 !important;
    font-family: Arial, Helvetica, "Segoe UI", sans-serif !important;
  }
  .tax-invoice-bill th {
    font-weight: 700 !important;
  }
  .no-print { display: none !important; }
  table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  th, td {
    overflow: visible !important;
    word-wrap: break-word;
  }
  ${BILL_PRINT_LAYOUT_CSS}
  @media print {
    html, body {
      position: static !important;
      overflow: visible !important;
    }
    *, *::before, *::after {
      transform: none !important;
      -webkit-transform: none !important;
    }
    thead { display: table-header-group; }
  }
`;
}
