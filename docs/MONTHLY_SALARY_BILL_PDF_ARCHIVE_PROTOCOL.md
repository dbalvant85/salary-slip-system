# Monthly Salary Bill PDF Archive Protocol

Status: implementation contract for the Monthly Salary Bill module.

## Scope and invariants

- Applies only to Monthly Salary Bills (PRIMARY and SECONDARY).
- The Difference Bill module is out of scope and must not be changed.
- A bill PDF is rendered only from the immutable salary-bill snapshot returned by the authenticated `/pdf-data` endpoint. It must never be rebuilt from current employee master, pay history, or current rates.
- Final Lock remains fail-closed until a verified archive record exists for the exact bill run and snapshot.
- A corrected bill is a new bill-run version and receives a new PDF archive. Existing archives are never replaced or deleted.

## Rendering contract

1. Use the two authored salary bill page templates, one page 1 and one page 2, in A4 landscape.
2. Wait for all local Marathi font faces and page assets to finish loading before capture.
3. Render each page independently at a fixed print scale. Do not split a page, add a third page, or silently reduce text until unreadable.
4. Produce a PDF containing exactly two A4-landscape pages. If either page overflows or cannot be captured, block export and report the failing page.
5. Verify the generated PDF structure and page count from the actual PDF bytes. DOM node count or CSS overflow checks alone are not PDF verification.
6. Calculate SHA-256 of the complete PDF bytes and independent SHA-256 hashes of the exact page-render payloads. The page hashes are metadata for the two captured page images; they must not be accepted as a substitute for validating the archived PDF bytes.
7. Keep the source data and rendered output tied to the same bill-run ID and version.

## Google Drive archive protocol

The existing Google Drive OAuth credential store and Drive API integration are reused; no new paid storage service is introduced.

1. Require a valid authenticated administrator session for archive creation and retrieval.
2. Upload the PDF bytes as a Drive file with a unique, non-reused name containing department, salary month, bill version, and bill-run identifier.
3. Store only the Drive file ID, byte length, MIME type, whole-PDF SHA-256, page hashes, bill-run ID, bill version, snapshot digest, verification status, and timestamps in D1. Do not store employee account values in archive metadata.
4. Download the just-uploaded file from Drive and verify its byte length, MIME type, whole-PDF SHA-256, PDF signature, and two-page A4-landscape structure. A successful upload response alone is not verification.
5. Insert a new archive row only after download verification succeeds. The row must be immutable at the application layer; a second archive for the same bill run is rejected unless it is an explicitly modelled new archive attempt with a unique ID and audit trail.
6. If Drive upload or download verification fails, do not create a verified archive row and do not permit Final Lock.

## Final Lock gate

Final Lock must query the archive record by the exact bill-run ID and require all of the following:

- Archive status is VERIFIED.
- The Drive file ID is present.
- The archived byte length is positive and the stored whole-PDF SHA-256 is valid.
- The archive's bill version and snapshot digest match the current immutable bill run.
- The two page hashes are present and valid.
- The two-page PDF verification metadata records A4 landscape for both pages.
- All eight existing approval checklist items pass.
- Administrator confirmation and PIN verification succeed.

The lock transaction must re-check the archive association and bill status in the same atomic transition that writes the lock and audit events. Presence of hashes on `salary_bill_runs` alone is insufficient.

## Failure and recovery

- A failed upload, failed download, hash mismatch, invalid PDF, page-count mismatch, orientation mismatch, snapshot mismatch, or missing checklist item blocks Final Lock.
- Retry must not overwrite a previously verified Drive file or archive row.
- An abandoned unverified Drive upload may be cleaned up only by a separately audited maintenance process; it must never be treated as a verified archive.
- Never include PINs, OAuth tokens, employee bank/GPF account values, or other secrets in logs or API error details.

## Required automated tests

- Reject non-PDF bytes, empty files, and PDFs with other than two pages.
- Reject pages that are not A4 landscape.
- Verify whole-file and page-payload hashes against independently computed values.
- Reject a Drive download whose bytes differ from the uploaded bytes.
- Reject duplicate or mismatched bill-run/version/snapshot associations.
- Prove Final Lock is rejected when hashes exist but no verified archive row exists.
- Prove Final Lock succeeds only with a matching verified archive and all eight checklist items.
- Prove an already locked bill and its archive cannot be overwritten or deleted through the application API.
