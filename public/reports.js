const reportTable = document.getElementById("reportTable");
const reportTitle = "RestoPOS Sales Report";
const dateStamp = new Date().toISOString().slice(0, 10);

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function downloadFile(content, type, filename) {
  const file = new Blob(["\uFEFF", content], { type });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getReportHtml() {
  const isArchiveView = document.getElementById("titleMainText")?.textContent.includes("Archive");
  const currentTitle = isArchiveView ? "RestoPOS Archive History Report" : "RestoPOS Sales Report";

  const rows = reportTable
    ? [...reportTable.querySelectorAll("tr")]
        .filter(row => row.style.display !== "none" && !row.id?.startsWith("empty"))
        .map(row =>
          [...row.querySelectorAll("th, td")].map(cell => {
            const select = cell.querySelector("select");
            return select ? select.value : cell.textContent.trim();
          })
        )
    : [];
  const [headerRow = [], ...dataRows] = rows;
  const tableHeader = headerRow.length
    ? `<thead><tr>${headerRow.map(value => `<th>${escapeHtml(value)}</th>`).join("")}</tr></thead>`
    : "";
  const tableBody = dataRows.map(row =>
    `<tr>${row.map(value => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`
  ).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${currentTitle}</title>
    <style>body{font-family:Arial,sans-serif;color:#222;padding:24px}h1{color:#315f45}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #bbb;padding:8px;text-align:left}th{background:#eaf1ec}p{margin:6px 0}@media print{body{padding:0}}</style>
    </head><body><h1>${currentTitle}</h1><table>${tableHeader}<tbody>${tableBody}</tbody></table></body></html>`;
}

const downloadReportButton = document.getElementById("downloadReportBtn");
const downloadReportOptions = document.getElementById("downloadReportOptions");

downloadReportButton?.addEventListener("click", () => {
  const isExpanded = downloadReportButton.getAttribute("aria-expanded") === "true";
  downloadReportButton.setAttribute("aria-expanded", String(!isExpanded));
  downloadReportOptions.hidden = isExpanded;
});

document.addEventListener("click", event => {
  if (event.target instanceof Element && !event.target.closest(".report-download-menu")) {
    if (downloadReportOptions) downloadReportOptions.hidden = true;
    downloadReportButton?.setAttribute("aria-expanded", "false");
  }
});

document.addEventListener("click", event => {
  const option = event.target instanceof Element ? event.target.closest("[data-report-format]") : null;
  if (!option) return;
  const format = option.dataset.reportFormat;
  downloadReportOptions.hidden = true;
  downloadReportButton?.setAttribute("aria-expanded", "false");
  if (format === "word") {
    downloadFile(getReportHtml(), "application/msword;charset=utf-8", `restopos-report-${dateStamp}.doc`);
  } else if (format === "excel") {
    downloadFile(getReportHtml(), "application/vnd.ms-excel;charset=utf-8", `restopos-report-${dateStamp}.xls`);
  } else if (format === "pdf") {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Please allow pop-ups to print or save the report as PDF.");
      return;
    }
    printWindow.addEventListener("load", () => {
      printWindow.focus();
      printWindow.print();
    }, { once: true });
    printWindow.document.open();
    printWindow.document.write(getReportHtml());
    printWindow.document.close();
  }
});
