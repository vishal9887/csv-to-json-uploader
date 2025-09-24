const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
dotenv.config();

const { getPool } = require('./db');

const CSV_FILE = process.env.CSV_FILE_PATH || './sample.csv';
const BATCH_SIZE = Number(process.env.BATCH_SIZE || 1000);

async function* parseCsvStream(filePath) {
  const stream = fs.createReadStream(filePath, { encoding: 'utf8' });
  let insideQuotes = false;
  let field = '';
  let row = [];

  for await (const chunk of stream) {
    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];

      if (ch === '"') {
        if (insideQuotes && i + 1 < chunk.length && chunk[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          insideQuotes = !insideQuotes;
        }
      } else if (ch === ',' && !insideQuotes) {
        row.push(field);
        field = '';
      } else if ((ch === '\n' || ch === '\r') && !insideQuotes) {
        if (ch === '\r') {
          continue;
        }
        row.push(field);
        field = '';
        yield row;
        row = [];
      } else {
        field += ch;
      }
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    yield row;
  }
}

function buildObjectFromHeaders(headers, values) {
  const out = {};
  for (let i = 0; i < headers.length; i++) {
    const rawKey = headers[i];
    const val = values[i] === undefined ? null : values[i].trim();

    if (!rawKey) continue;

    const parts = rawKey.split('.');
    let cursor = out;
    for (let p = 0; p < parts.length; p++) {
      const key = parts[p];
      if (p === parts.length - 1) {
        cursor[key] = val;
      } else {
        cursor[key] = cursor[key] || {};
        cursor = cursor[key];
      }
    }
  }
  return out;
}

function mapToDbRow(parsedObj) {
  const nameObj = parsedObj.name || {};
  const firstName = nameObj.firstName || '';
  const lastName = nameObj.lastName || '';
  const fullName = `${firstName} ${lastName}`.trim();

  const ageRaw = parsedObj.age ?? parsedObj.Age ?? '';
  const age = parseInt(ageRaw, 10);
  const safeAge = Number.isFinite(age) ? age : null;

  const address = parsedObj.address && Object.keys(parsedObj.address).length ? parsedObj.address : null;

  const additional = { ...parsedObj };
  delete additional.name;
  delete additional.age;
  delete additional.address;

  return {
    name: fullName,
    age: safeAge,
    address,
    additional_info: Object.keys(additional).length ? additional : null
  };
}

async function insertBatch(pool, rows) {
  if (!rows.length) return;
  const values = [];
  const valuePlaceholders = rows.map((r, idx) => {
    const base = idx * 4;
    values.push(r.name, r.age, JSON.stringify(r.address), JSON.stringify(r.additional_info));
    return `($${base + 1}, $${base + 2}, $${base + 3}::jsonb, $${base + 4}::jsonb)`;
  });

  const text = `
    INSERT INTO public.users ("name", age, address, additional_info)
    VALUES ${valuePlaceholders.join(', ')}
    RETURNING id
  `;
  await pool.query(text, values);
}

function classifyAge(age, counts) {
  if (!Number.isFinite(age)) {
    counts.unknown = (counts.unknown || 0) + 1;
    return;
  }
  if (age < 20) counts.lt20++;
  else if (age < 40) counts.tw20to40++;
  else if (age < 60) counts.fortyToSixty++;
  else counts.gt60++;
}

async function main() {
  console.log('Starting CSV -> JSON -> Postgres pipeline');
  const filePath = path.resolve(process.cwd(), CSV_FILE);
  if (!fs.existsSync(filePath)) {
    console.error('CSV file not found at', filePath);
    process.exit(1);
  }

  const pool = getPool();

  const rowIterator = parseCsvStream(filePath);

  const first = await rowIterator.next();
  if (first.done) {
    console.error('Empty CSV');
    process.exit(1);
  }
  const rawHeaders = first.value.map(h => (h || '').trim());
  console.log('Detected headers:', rawHeaders);

  let batch = [];
  const counts = {
    lt20: 0,
    tw20to40: 0,
    fortyToSixty: 0,
    gt60: 0,
    unknown: 0
  };

  let processed = 0;

  try {
    for await (const row of rowIterator) {
      const padded = rawHeaders.map((_, i) => row[i] === undefined ? '' : row[i]);
      const parsedObj = buildObjectFromHeaders(rawHeaders, padded);
      const dbRow = mapToDbRow(parsedObj);

      classifyAge(dbRow.age, counts);

      batch.push(dbRow);
      processed++;

      if (batch.length >= BATCH_SIZE) {
        await insertBatch(pool, batch);
        console.log(`Inserted ${processed} rows so far...`);
        batch = [];
      }
    }

    if (batch.length) {
      await insertBatch(pool, batch);
    }

    const totalCount = counts.lt20 + counts.tw20to40 + counts.fortyToSixty + counts.gt60 + counts.unknown;

    console.log('\n=== Age-Group % Distribution Report ===');
    function pct(cnt) {
      if (totalCount === 0) return '0%';
      const raw = (cnt * 1000) / totalCount;
      const roundedTenth = Math.round(raw);
      const asNumber = roundedTenth / 10;
      return Number.isInteger(asNumber) ? `${asNumber}%` : `${asNumber}%`;
    }

    console.log(`< 20        : ${counts.lt20} (${pct(counts.lt20)})`);
    console.log(`20 to 40   : ${counts.tw20to40} (${pct(counts.tw20to40)})`);
    console.log(`40 to 60   : ${counts.fortyToSixty} (${pct(counts.fortyToSixty)})`);
    console.log(`> 60       : ${counts.gt60} (${pct(counts.gt60)})`);
    if (counts.unknown) console.log(`Unknown age : ${counts.unknown}`);
    console.log('--------------------------------------');
    console.log(`Total processed rows: ${processed}`);

  } catch (err) {
    console.error('Error during processing:', err);
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { parseCsvStream, buildObjectFromHeaders, mapToDbRow, main };
