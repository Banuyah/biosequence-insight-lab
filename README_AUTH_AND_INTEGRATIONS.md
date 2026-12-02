# Advanced integrations and account setup

## Account registration and Gmail password recovery

The Flask backend stores users in SQLite and hashes passwords with Werkzeug. Password reset links are signed, expire after 30 minutes, and are emailed using Gmail SMTP. For Gmail, enable 2-Step Verification and create a Google App Password. Do not use your normal Gmail password.

1. Copy `backend/.env.example` to `backend/.env`.
2. Set `SECRET_KEY` to a long random value.
3. Set `GMAIL_ADDRESS` and `GMAIL_APP_PASSWORD` to the sending mailbox and its App Password.
4. Set `FRONTEND_BASE_URL` to the deployed frontend URL (local default: `http://localhost:5173`).
5. Set `NCBI_EMAIL` to a contact email for NCBI requests.
6. Install dependencies with `pip install -r requirements.txt`.

Never commit `.env`, `users.sqlite3`, or credentials. Use HTTPS in production. Add rate limiting, CSRF protection, email verification, secure cookie settings, account lockout and database backups before public deployment. The current login endpoint establishes a Flask session; existing legacy analysis endpoints are not yet uniformly gated by that session, so add authorization middleware before exposing the application publicly.

## External scientific tools

- **MUSCLE / Clustal Omega:** install the relevant executable on the backend host and ensure it is on PATH. The `/api/msa` endpoint executes the selected aligner.
- **UPGMA / Neighbor Joining:** `/api/phylo/tree` accepts a symmetric distance matrix and returns Newick output plus a workflow explanation.
- **NCBI BLAST:** `/api/blast` submits a query through Biopython to NCBI. Requires network access and `NCBI_EMAIL`; NCBI usage limits and policies apply.
- **FASTQ QC:** `/api/fastq/qc` accepts FASTQ/FASTQ.GZ and calculates read count, length, GC, N bases and mean Phred score. It is a FastQC-style basic report, not the full FastQC application.
- **SPAdes:** install SPAdes on the backend host. `/api/assembly/spades` accepts paired or single-end FASTQ files. Long-running production jobs should be queued asynchronously rather than run in a web request.
- **DESeq2:** install R and Bioconductor DESeq2. `/api/rnaseq/deseq2` accepts a raw count matrix CSV and metadata CSV with a `condition` column; the included R script is a two-condition starter workflow.

## Important limitations before production

The integrations are executable adapters, not bundled installations of third-party bioinformatics software. MUSCLE, Clustal Omega, SPAdes, R and DESeq2 must be separately installed. NCBI BLAST needs internet access. For production, move long workflows to a task queue, enforce upload limits and per-user quotas, scan uploads, isolate subprocesses in containers, and store generated results in managed storage. The tree response includes Newick for visualization; an interactive tree viewer is still a frontend enhancement to add.
