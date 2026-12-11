export function waitForReportImages(root, timeoutMs) {
  const images = Array.from((root && root.querySelectorAll("img")) || []);
  const pending = images.filter((img) => !img.complete);
  if (!pending.length) return Promise.resolve();
  return new Promise((resolve) => {
    let left = pending.length;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs == null ? 2500 : timeoutMs);
    pending.forEach((img) => {
      const done = () => {
        left -= 1;
        if (left <= 0) {
          clearTimeout(timer);
          finish();
        }
      };
      img.addEventListener("load", done, { once: true });
      img.addEventListener("error", done, { once: true });
    });
  });
}

export async function printAuditReport(report, html) {
  const previous = document.title;
  const host = document.createElement("div");
  host.id = "audit-report-print";
  host.innerHTML = html;
  document.body.classList.add("audit-report-printing");
  document.body.appendChild(host);
  document.title = report.fileName || previous;
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    document.title = previous;
    document.body.classList.remove("audit-report-printing");
    if (host.parentNode) host.parentNode.removeChild(host);
    window.removeEventListener("afterprint", restore);
  };
  window.addEventListener("afterprint", restore);
  setTimeout(restore, 120000);
  await waitForReportImages(host, 2500);
  window.print();
}
