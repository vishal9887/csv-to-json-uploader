# CSV to JSON Uploader

**What this is**: A small Node.js application that reads a CSV file (from a configurable path), parses it with custom logic (no CSV npm packages), converts each row to a nested JSON object (supports dotted keys like `a.b.c`), maps mandatory fields into specific Postgres columns, stores the rows into `public.users`, and prints an age-distribution report.

## Files included
- `package.json` - scripts & dependencies
- `.env.example` - example environment variables
- `create_table.sql` - SQL to create the target table
- `sample.csv` - example CSV to test with
- `src/index.js` - simple Express trigger + health endpoint
- `src/processor.js` - core parser, mapper, DB batch inserter & report
- `src/db.js` - Postgres pool helper
- `README.md` - this file

## Quickstart / Installation guidance

1. **Prerequisites**:
   - Node.js v18+
   - Postgres server reachable with a user + database
   - `psql` or other SQL client to create the table

2. **Get the project**:
   - Unzip the provided archive or clone the repo if using Git.

3. **Configure**:
   - Copy `.env.example` to `.env` and fill in your Postgres credentials and `CSV_FILE_PATH`.
     ```bash
     cp .env.example .env
     ```

4. **Install dependencies**:
   ```bash
   npm install
   ```

5. **Create the database table**:
   ```bash
   psql -h $PGHOST -U $PGUSER -d $PGDATABASE -f create_table.sql
   ```
   (or run equivalent SQL in your Postgres client)

6. **Test with sample file (CLI)**:
   - The example `sample.csv` is bundled. Run:
   ```bash
   npm run process
   ```
   - The script will stream-parse `sample.csv`, insert rows into `public.users`, and print an age distribution report.

7. **Run as a server + trigger via HTTP**:
   ```bash
   npm start
   ```
   - Visit `http://localhost:3000/health` to check the server.
   - Trigger processing: `GET http://localhost:3000/process` (non-blocking trigger).

## Notes & assumptions
- The parser supports quoted fields and escaped quotes (double-double-quote).
- **Assumption**: fields do not contain embedded newline characters. If your CSV has fields with embedded newlines inside quoted fields, tell me and I can extend the parser to support that robustly.
- Mandatory fields expected: `name.firstName`, `name.lastName`, `age` (case-sensitive).
- Address headers should start with `address.` to be assembled into the `address` jsonb column.
- Non-mapped fields go to `additional_info` as JSON.
- Batch size is configurable via `BATCH_SIZE` env var (default 1000). Tune for performance.

## Next steps / improvements (optional)
- Add `/upload` endpoint to accept multipart file uploads.
- Add unit tests for the parser and mapping logic.
- Add Docker Compose with Postgres for easy local testing.
- Add an idempotency mechanism (unique constraint or ingestion id) to avoid duplicate inserts.
