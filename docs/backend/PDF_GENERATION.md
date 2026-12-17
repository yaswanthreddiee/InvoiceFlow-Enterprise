# PDF Generation & Private Storage

Implemented in [pdf.service.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/src/modules/pdf/pdf.service.ts) and [file.service.ts](file:///c:/Users/DELL/Downloads/invoiceApp/backend/src/modules/files/file.service.ts).

- **HTML/CSS Compiler:** Reads `invoice_snapshots` (`companySnapshot`, `customerSnapshot`, `templateVersionSnapshot`, `calculationBreakdown`), renders UPI payment QR SVG (`qrcode`), and formats multi-page tables (`thead { display: table-header-group; }`) with page number footers.
- **Headless Browser Rendering:** Uses `playwright-core` with Chrome/Edge/Chromium (`CHROMIUM_EXECUTABLE_PATH` auto-detected) to render A4/A5/Letter PDFs.
- **Private Storage & Signed Access:** PDFs and receipts are written to private storage (`LOCAL_STORAGE_DIR` or configured cloud provider) with SHA-256 checksums and served exclusively via HMAC-signed short-lived download URLs (`/api/files/:id/download?token=...`).
