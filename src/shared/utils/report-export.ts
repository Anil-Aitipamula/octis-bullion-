/**
 * Gold Shop–style report export (Excel via SheetJS, PDF via jsPDF).
 * Palette matches GS: brown header, cream alt rows, gold accents.
 */

import * as XLSX from "xlsx";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const PDF_BROWN: [number, number, number] = [107, 58, 42];
const PDF_CREAM: [number, number, number] = [253, 248, 240];
const PDF_GOLD: [number, number, number] = [245, 230, 200];
const PDF_TEXT: [number, number, number] = [45, 22, 14];

export type ReportExportFormat = "excel" | "pdf";

export interface ReportExportColumn<T> {
  header: string;
  accessor: (row: T) => string | number | null | undefined;
}

function cellText(value: string | number | null | undefined): string | number {
  if (value == null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? value : "";
  return String(value);
}

function buildMatrix<T>(rows: T[], columns: ReportExportColumn<T>[]) {
  const headers = columns.map((c) => c.header);
  const data = rows.map((row) => columns.map((c) => cellText(c.accessor(row))));
  return { headers, data };
}

function downloadBlob(filename: string, blob: Blob) {
  if (typeof window === "undefined") return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function exportReportExcel<T>(
  filename: string,
  title: string,
  rows: T[],
  columns: ReportExportColumn<T>[],
) {
  const { headers, data } = buildMatrix(rows, columns);
  const sheet = XLSX.utils.aoa_to_sheet([[title], [], headers, ...data]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Report");
  const buffer = XLSX.write(book, { bookType: "xlsx", type: "array" });
  downloadBlob(
    filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`,
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
}

export function exportReportPdf<T>(
  filename: string,
  title: string,
  rows: T[],
  columns: ReportExportColumn<T>[],
) {
  const { headers, data } = buildMatrix(rows, columns);
  const doc = new jsPDF({ orientation: columns.length > 7 ? "landscape" : "portrait" });
  doc.setFontSize(14);
  doc.setTextColor(...PDF_BROWN);
  doc.text(title, 14, 16);
  doc.setFontSize(9);
  doc.setTextColor(...PDF_TEXT);
  doc.text(new Date().toLocaleString("en-IN"), 14, 22);

  autoTable(doc, {
    startY: 26,
    head: [headers.map(String)],
    body: data.map((row) => row.map((cell) => String(cell))),
    styles: {
      fontSize: 8,
      textColor: PDF_TEXT,
      lineColor: PDF_GOLD,
      lineWidth: 0.2,
      cellPadding: 2,
    },
    headStyles: {
      fillColor: PDF_BROWN,
      textColor: [255, 255, 255],
      fontStyle: "bold",
    },
    alternateRowStyles: {
      fillColor: PDF_CREAM,
    },
  });

  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

export function exportReport<T>(
  format: ReportExportFormat,
  opts: {
    filename: string;
    title: string;
    rows: T[];
    columns: ReportExportColumn<T>[];
  },
) {
  if (format === "excel") {
    exportReportExcel(opts.filename, opts.title, opts.rows, opts.columns);
  } else {
    exportReportPdf(opts.filename, opts.title, opts.rows, opts.columns);
  }
}
