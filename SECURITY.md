# Security and trust boundary

Counterfoil is a local, unauthenticated, single-operator reference, not a production
accounts-payable system. Use GitHub issues for reproducible problems without
including personal information, real invoices or credentials.

## Input and execution

The server binds only to 127.0.0.1:8800 and acquires the listener before opening the
workspace. A second instance cannot mutate the active database on startup.
Host, CSRF, Origin / Sec-Fetch-Site and content checks reduce accidental browser
writes; they do not authenticate a person or protect against another local
process/user, malware or same-origin script compromise. Do not expose it publicly.

The service accepts at most 8 MiB of PDF/PNG bytes, two PDF pages and 12-megapixel
page rasters. It rejects path-like filenames and does not execute document scripts.
PDF.js has evaluation disabled. Raster/OCR libraries are native/WASM dependencies;
this is not a hardened document sandbox or full memory/time isolation boundary.
The local queue accepts at most four pending jobs and the workspace at most 100
documents. No URL ingestion, email fetching or document upload to an AI endpoint
is implemented. Dependency installation itself requires registry access.

## Review integrity

Money is parsed as exact integer cents. Matching uses saved fields, the current
reference and approved allocations in a single SQLite transaction. Stale reviewer
versions are refused. Approved documents cannot be edited until reopened, which
releases allocations. Reference replacement is blocked while approvals exist.

SHA-256 identifies identical bytes, not authenticity. A supplier/invoice business
key flags another active record, but OCR errors or incorrect manual edits can hide
a duplicate. A newly arriving duplicate is blocked; it does not automatically
revoke an existing approval. Rejecting the extra record preserves the survivor.

The OCR engine score is not a calibrated probability or field-accuracy estimate.
The parser supports printed-English labels and simple item tables; unknown
layouts, handwriting, unfamiliar suppliers, rotations and poor scans may fail.
Missing fields and deterministic mismatches block approval. Plausible but wrong
values can still pass, so source review is required. Reference data and local
reviewer inputs are trusted. Corrections record a reason, not an attested identity.
No dual control, independent identity, legal tax validation, bank-account change
detection, payment authority or fraud certification is claimed.

## Local storage and export

The ignored workspace directory is private to the local account (0700); SQLite
files use 0600 with a restrictive process umask. Data is not encrypted at rest.
Original source bytes, OCR evidence and review history persist in SQLite. An
interrupted job becomes failed/retryable after restart. There is no background
recovery that silently guesses results. The history is append-only through the
app, but a filesystem owner can modify the database; it is not tamper-proof.

CSV contains approved records only; JSON evidence retains OCR fragments, spatial
rows, coordinates, source hash and correction/decision events. These exports can
contain any content a local operator uploaded. Bundled/exported repository
examples are synthetic, with no bank details, credentials or customer data.
There is no automated retention/deletion policy, accounting posting or payment.
