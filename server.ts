import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import mammoth from 'mammoth';
import multer from 'multer';
import * as XLSX from 'xlsx';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Load only the public Firebase web API key for server-side ID token verification
let firebaseApiKey = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { apiKey?: string };
    firebaseApiKey = cfg.apiKey || '';
  }
} catch (err) {
  console.error('Could not read firebase-applet-config.json:', err);
}

// Confined upload storage directory for keeping original reference documents
const UPLOAD_DIR = path.resolve(__dirname, 'data', 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.xlsx',
  '.xls',
  '.csv',
  '.txt',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
]);

const MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
};

const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 5,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(
        new Error(
          `Unsupported file type (${ext || 'unknown'}). Upload PDF, DOCX, XLSX, XLS, CSV, TXT, PNG, JPG, or WEBP files.`
        )
      );
      return;
    }
    cb(null, true);
  },
});

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthedRequest extends Request {
  verifiedUser?: VerifiedUser;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      'Document extraction service is not configured with a Gemini API key. Check Settings > Secrets.'
    );
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function verifyFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in with Google.' });
    return;
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  if (!firebaseApiKey) {
    res.status(503).json({ error: 'Authentication verification is unavailable.' });
    return;
  }

  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) {
      res.status(401).json({ error: 'Could not verify user account.' });
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: 'A verified email account is required to import documents.' });
      return;
    }
    req.verifiedUser = {
      uid: user.localId,
      email: user.email || '',
      emailVerified: Boolean(user.emailVerified),
    };
    next();
  } catch (err) {
    console.error('Firebase ID token verification failed:', err);
    res.status(502).json({ error: 'Failed to verify authentication with Firebase.' });
  }
}

function sanitizeDownloadFilename(name: string): string {
  const base = path.basename(name || 'document');
  return base.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'document';
}

function resolveConfinedPath(filename: string): string | null {
  const resolved = path.resolve(UPLOAD_DIR, filename);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    detectedYear: {
      type: 'integer',
      description: 'Programme year identified in the document (e.g. 2027), or 0 if not present or unclear.',
    },
    detectedSourceOrganisation: {
      type: 'string',
      description: 'Source organisation or body named in the document header/footer, or empty string if absent.',
    },
    detectedLevel: {
      type: 'string',
      enum: ['', 'national', 'rh', 'congregation'],
      description: 'Detected organisational level if clearly indicated, otherwise empty string.',
    },
    documentNotes: {
      type: 'string',
      description: 'Brief note about unreadable sections, scan quality, or ambiguity. Empty string if clean.',
    },
    events: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Event, meeting, holiday, or school-term name verbatim preserving Shona spellings. Empty string only if illegible.',
          },
          description: {
            type: 'string',
            description: 'Concise description stated in the document. Do NOT invent details; leave empty if absent.',
          },
          startDate: {
            type: 'string',
            description: 'ISO date YYYY-MM-DD if clearly present. Empty string if missing or uncertain.',
          },
          endDate: {
            type: 'string',
            description: 'ISO end date YYYY-MM-DD for ranges, same as startDate for single-day if clear, or empty string.',
          },
          startTime: {
            type: 'string',
            description: '24-hour HH:MM if clearly stated, otherwise empty string.',
          },
          endTime: {
            type: 'string',
            description: '24-hour HH:MM if clearly stated, otherwise empty string.',
          },
          venue: {
            type: 'string',
            description: 'Venue or location stated in the document. Empty string if absent.',
          },
          responsibleOrganisation: {
            type: 'string',
            description: 'Responsible league, Sungano, Rangano Huru, congregation, or committee named. Empty string if absent.',
          },
          category: {
            type: 'string',
            description: 'Best matching category from the list, or Other if uncertain.',
          },
          isPublicHoliday: {
            type: 'boolean',
            description: 'True only if the entry is explicitly a national/public holiday.',
          },
          isSchoolTerm: {
            type: 'boolean',
            description: 'True only if the entry is explicitly a school term opening/closing/holiday period.',
          },
          confidence: {
            type: 'string',
            enum: ['high', 'medium', 'low'],
          },
          flags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Short warning flags such as "Uncertain date", "Missing venue", "Unreadable text", "Year assumed", "Missing organisation", "Incomplete entry".',
          },
          rawExcerpt: {
            type: 'string',
            description: 'Short verbatim snippet (max 240 chars) from the source text/row for audit reference.',
          },
        },
        required: [
          'title',
          'description',
          'startDate',
          'endDate',
          'startTime',
          'endTime',
          'venue',
          'responsibleOrganisation',
          'category',
          'isPublicHoliday',
          'isSchoolTerm',
          'confidence',
          'flags',
          'rawExcerpt',
        ],
      },
    },
  },
  required: [
    'detectedYear',
    'detectedSourceOrganisation',
    'detectedLevel',
    'documentNotes',
    'events',
  ],
};

const SYSTEM_INSTRUCTION = `You are a careful church programme document extraction specialist for Reformed Church International (RCI).
Your task is to extract EVERY structured annual programme entry, public holiday, and school-term entry from the supplied document (PDF, scanned image via OCR, Word text, spreadsheet/CSV rows, or plain text).

CRITICAL ACCURACY RULES:
1. NEVER invent, guess, or fabricate missing dates, venues, responsible organisations, descriptions, or event titles. If a value is not explicitly written in the document, return an empty string "" and add a matching flag (e.g. "Missing date", "Missing venue", "Missing organisation").
2. PRESERVE original Shona names, spellings, capitalisation, and church terminology verbatim (for example: Sungano yeVarume, Sungano yeMadzimai, Sungano yeVakomana, Sungano yeVasikana, Chiedza Chenyika, Christian Couples League, Sunday School (Children's Ministries), Rangano Huru, Nhevedzano, Musangano, Synod, etc.). Never translate or replace Shona terms.
3. Dates must use ISO format YYYY-MM-DD when clearly readable. If a date is partial (e.g. "15 March" without a year) and the document clearly states a programme year, use that year and add the flag "Year inferred from document". If a date is ambiguous, unreadable, or incomplete, leave startDate/endDate as "" and add "Uncertain date" or "Missing date" with confidence "low".
4. Preserve multiple events that occur on the same date as separate array items. Never merge distinct events.
5. For date ranges (e.g. "10–12 April 2027" or "Term 1: 12 Jan to 2 Apr"), put the start in startDate and end in endDate.
6. Set isPublicHoliday=true for public/national holidays (e.g. Heroes' Day, Independence Day, Christmas Day, Good Friday, Easter Monday). Set isSchoolTerm=true for school terms/openings/closings.
7. Choose category from: Worship & Prayer, Conference / Convention, Synod & Governance, Rangano Huru Meeting, Leadership & Training, Women (Madzimai), Men (Varume), Youth & Students, Sunday School, Music & Festival, Evangelism & Outreach, Fundraising, Retreat / Family, Ordination & Licensing, Community & Special Day, Other.
8. Include a short verbatim rawExcerpt from the source document for each entry.
9. Ignore decorative headers, page numbers, table borders, and boilerplate footers unless they identify the source organisation or programme year.`;

function extractSpreadsheetText(buffer: Buffer): string {
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sections: string[] = [];
  for (const sheetName of workbook.SheetNames.slice(0, 12)) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;
    const csv = XLSX.utils.sheet_to_csv(sheet, { blankrows: false, RS: '\n' }).trim();
    if (csv) {
      sections.push(`=== SHEET: ${sheetName} ===\n${csv}`);
    }
  }
  return sections.join('\n\n').slice(0, 120000);
}

async function extractTextFromFile(
  buffer: Buffer,
  ext: string
): Promise<{ mode: 'multimodal'; mimeType: string } | { mode: 'text'; text: string }> {
  if (ext === '.pdf') {
    return { mode: 'multimodal', mimeType: 'application/pdf' };
  }
  if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp') {
    return { mode: 'multimodal', mimeType: MIME_BY_EXT[ext] || 'image/png' };
  }
  if (ext === '.docx') {
    const result = await mammoth.extractRawText({ buffer });
    return { mode: 'text', text: (result.value || '').slice(0, 120000) };
  }
  if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
    const text = extractSpreadsheetText(buffer);
    return { mode: 'text', text };
  }
  // .txt
  return { mode: 'text', text: buffer.toString('utf8').slice(0, 120000) };
}

interface StoredFileMeta {
  fileId: string;
  ext: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByUid: string;
  uploadedAt: string;
}

function saveUploadedReference(
  file: Express.Multer.File,
  ext: string,
  userId: string
): StoredFileMeta {
  const fileId = `impfile_${crypto.randomBytes(12).toString('hex')}`;
  const storedName = `${fileId}${ext}`;
  const metaName = `${fileId}.meta.json`;
  const dataPath = resolveConfinedPath(storedName);
  const metaPath = resolveConfinedPath(metaName);
  if (!dataPath || !metaPath) {
    throw new Error('Invalid upload storage path.');
  }
  const meta: StoredFileMeta = {
    fileId,
    ext,
    originalFilename: sanitizeDownloadFilename(file.originalname),
    mimeType: MIME_BY_EXT[ext] || 'application/octet-stream',
    sizeBytes: file.size,
    uploadedByUid: userId,
    uploadedAt: new Date().toISOString(),
  };
  fs.writeFileSync(dataPath, file.buffer);
  fs.writeFileSync(metaPath, JSON.stringify(meta), 'utf8');
  return meta;
}

async function runGeminiExtraction(
  extracted: { mode: 'multimodal'; mimeType: string } | { mode: 'text'; text: string },
  buffer: Buffer,
  originalFilename: string,
  hintYear: number,
  sourceClassification: string
) {
  const ai = getGeminiClient();

  const promptText = [
    `Source filename: ${sanitizeDownloadFilename(originalFilename)}`,
    hintYear > 0 ? `Target programme year context (do not override explicit document dates): ${hintYear}` : '',
    sourceClassification ? `User-selected source classification hint: ${sourceClassification}` : '',
    'Extract all events, public holidays, and school-term dates faithfully into the JSON schema.',
  ]
    .filter(Boolean)
    .join('\n');

  const inputBlocks: Array<Record<string, unknown>> = [];

  if (extracted.mode === 'multimodal') {
    const blockType = extracted.mimeType === 'application/pdf' ? 'document' : 'image';
    inputBlocks.push({
      type: blockType,
      mime_type: extracted.mimeType,
      data: buffer.toString('base64'),
    });
    inputBlocks.push({
      type: 'text',
      text: `${promptText}\nIf this PDF or image is scanned, perform careful OCR before extracting rows. Flag any unreadable or blurry words.`,
    });
  } else {
    if (!extracted.text.trim()) {
      return {
        detectedYear: 0,
        detectedSourceOrganisation: '',
        detectedLevel: '',
        documentNotes: 'The file appeared to contain no readable text.',
        events: [],
      };
    }
    inputBlocks.push({
      type: 'text',
      text: `${promptText}\n\nDOCUMENT CONTENT:\n${extracted.text}`,
    });
  }

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: inputBlocks as unknown as string,
    system_instruction: SYSTEM_INSTRUCTION,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: EXTRACTION_SCHEMA,
    },
  });

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    throw new Error('The extraction engine returned an empty response for this document.');
  }

  let parsed: {
    detectedYear?: number;
    detectedSourceOrganisation?: string;
    detectedLevel?: string;
    documentNotes?: string;
    events?: Array<Record<string, unknown>>;
  };
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Could not parse structured events from this document. Please verify file readability.');
  }

  const safeDate = (v: unknown): string => {
    const s = typeof v === 'string' ? v.trim() : '';
    return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
  };

  const safeTime = (v: unknown): string => {
    const s = typeof v === 'string' ? v.trim() : '';
    return /^\d{2}:\d{2}$/.test(s) ? s : '';
  };

  const events = Array.isArray(parsed.events)
    ? parsed.events.slice(0, 250).map((item) => {
        const startDate = safeDate(item.startDate);
        const endDateRaw = safeDate(item.endDate);
        const endDate =
          startDate && endDateRaw && endDateRaw >= startDate
            ? endDateRaw
            : startDate;
        const rawFlags = Array.isArray(item.flags)
          ? item.flags.filter((f): f is string => typeof f === 'string').slice(0, 8)
          : [];
        const flags = new Set(rawFlags);
        const title = typeof item.title === 'string' ? item.title.trim().slice(0, 200) : '';
        const venue = typeof item.venue === 'string' ? item.venue.trim().slice(0, 250) : '';
        const responsibleOrganisation =
          typeof item.responsibleOrganisation === 'string'
            ? item.responsibleOrganisation.trim().slice(0, 200)
            : '';

        if (!title) flags.add('Missing event title');
        if (!startDate) flags.add('Missing date');
        if (!venue) flags.add('Missing venue');
        if (!responsibleOrganisation) flags.add('Missing organisation');

        const confidenceRaw = item.confidence;
        const confidence: 'high' | 'medium' | 'low' =
          !startDate || !title
            ? 'low'
            : confidenceRaw === 'high' || confidenceRaw === 'medium' || confidenceRaw === 'low'
              ? confidenceRaw
              : 'medium';

        return {
          title,
          description:
            typeof item.description === 'string' ? item.description.trim().slice(0, 2000) : '',
          startDate,
          endDate,
          startTime: safeTime(item.startTime),
          endTime: safeTime(item.endTime),
          venue,
          responsibleOrganisation,
          category:
            typeof item.category === 'string' && item.category.trim()
              ? item.category.trim().slice(0, 100)
              : 'Other',
          isPublicHoliday: Boolean(item.isPublicHoliday),
          isSchoolTerm: Boolean(item.isSchoolTerm),
          confidence,
          flags: Array.from(flags),
          rawExcerpt:
            typeof item.rawExcerpt === 'string' ? item.rawExcerpt.trim().slice(0, 500) : '',
        };
      })
    : [];

  return {
    detectedYear: typeof parsed.detectedYear === 'number' ? parsed.detectedYear : 0,
    detectedSourceOrganisation:
      typeof parsed.detectedSourceOrganisation === 'string'
        ? parsed.detectedSourceOrganisation.trim().slice(0, 160)
        : '',
    detectedLevel:
      parsed.detectedLevel === 'national' ||
      parsed.detectedLevel === 'rh' ||
      parsed.detectedLevel === 'congregation'
        ? parsed.detectedLevel
        : '',
    documentNotes:
      typeof parsed.documentNotes === 'string' ? parsed.documentNotes.trim().slice(0, 500) : '',
    events,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post(
    '/api/import/extract',
    verifyFirebaseAuth,
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      upload.array('files', 5)(req, res, (err: unknown) => {
        if (err) {
          const message =
            err instanceof Error ? err.message : 'Invalid file upload request.';
          res.status(400).json({ error: message });
          return;
        }
        next();
      });
    },
    async (req: AuthedRequest, res: Response) => {
      const files = (req.files as Express.Multer.File[]) || [];
      if (!files.length) {
        res.status(400).json({ error: 'Please select at least one document to extract.' });
        return;
      }

      const hintYearRaw = Number(req.body?.programmeYear);
      const hintYear =
        Number.isInteger(hintYearRaw) && hintYearRaw >= 2026 && hintYearRaw <= 2035
          ? hintYearRaw
          : 2027;
      const sourceClassification =
        typeof req.body?.sourceClassification === 'string'
          ? req.body.sourceClassification.slice(0, 40)
          : '';

      const results: Array<Record<string, unknown>> = [];

      for (const file of files) {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const safeName = sanitizeDownloadFilename(file.originalname);
        let savedMeta: StoredFileMeta | null = null;
        try {
          savedMeta = saveUploadedReference(file, ext, req.verifiedUser!.uid);
          const extractedRaw = await extractTextFromFile(file.buffer, ext);
          const extraction = await runGeminiExtraction(
            extractedRaw,
            file.buffer,
            safeName,
            hintYear,
            sourceClassification
          );

          results.push({
            ok: true,
            fileId: savedMeta.fileId,
            originalFilename: savedMeta.originalFilename,
            mimeType: savedMeta.mimeType,
            sizeBytes: savedMeta.sizeBytes,
            extractionMethod:
              extractedRaw.mode === 'multimodal' ? 'ocr_multimodal' : 'structured_text',
            ...extraction,
          });
        } catch (err) {
          if (savedMeta) {
            const orphanData = resolveConfinedPath(`${savedMeta.fileId}${savedMeta.ext}`);
            const orphanMeta = resolveConfinedPath(`${savedMeta.fileId}.meta.json`);
            if (orphanData && fs.existsSync(orphanData)) fs.unlinkSync(orphanData);
            if (orphanMeta && fs.existsSync(orphanMeta)) fs.unlinkSync(orphanMeta);
          }
          const statusCode =
            (err as Error & { statusCode?: number }).statusCode || 500;
          const rawMsg = err instanceof Error ? err.message : 'Failed to process document.';
          let userMsg = rawMsg;
          if (rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
            userMsg =
              'Document extraction could not authenticate with the Gemini API. Please check your key in Settings > Secrets.';
          } else if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
            userMsg =
              'Extraction quota limit reached temporarily. Please wait a moment and try again.';
          }
          results.push({
            ok: false,
            originalFilename: safeName,
            sizeBytes: file.size,
            mimeType: MIME_BY_EXT[ext] || file.mimetype || 'application/octet-stream',
            error: userMsg,
            statusCode,
          });
        }
      }

      const anySuccess = results.some((r) => r.ok);
      res.status(anySuccess ? 200 : 422).json({ results });
    }
  );

  app.get('/api/import/files/:fileId', verifyFirebaseAuth, (req: AuthedRequest, res: Response) => {
    const { fileId } = req.params;
    if (!SAFE_ID_REGEX.test(fileId)) {
      res.status(400).json({ error: 'Invalid reference file identifier.' });
      return;
    }

    const metaPath = resolveConfinedPath(`${fileId}.meta.json`);
    if (!metaPath || !fs.existsSync(metaPath)) {
      res.status(404).json({
        error:
          'The original file is no longer available on the server host. Extracted records and import history remain preserved in Cloud Firestore.',
      });
      return;
    }

    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as StoredFileMeta;
      const isUploader = meta.uploadedByUid === req.verifiedUser!.uid;
      const isOwnerAdmin =
        req.verifiedUser!.emailVerified &&
        req.verifiedUser!.email.toLowerCase() === 'daddysash5@gmail.com';
      if (!isUploader && !isOwnerAdmin) {
        res.status(403).json({
          error: 'You do not have permission to download this reference document.',
        });
        return;
      }
      if (!ALLOWED_EXTENSIONS.has(meta.ext)) {
        res.status(400).json({ error: 'Invalid file type.' });
        return;
      }
      const dataPath = resolveConfinedPath(`${fileId}${meta.ext}`);
      if (!dataPath || !fs.existsSync(dataPath)) {
        res.status(404).json({ error: 'Original file data not found.' });
        return;
      }
      const safeName = sanitizeDownloadFilename(meta.originalFilename);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      fs.createReadStream(dataPath).pipe(res);
    } catch (err) {
      console.error('Error serving uploaded reference file:', err);
      res.status(500).json({ error: 'Could not read reference file.' });
    }
  });

  // ---------------------------------------------------------------------------
  // AI Programme Assistant (Gemini Interactions API — server-side only)
  // ---------------------------------------------------------------------------
  interface CompactEventInput {
    id?: string;
    title?: string;
    level?: string;
    rhId?: string;
    congregationId?: string;
    startDate?: string;
    endDate?: string;
    venue?: string;
    category?: string;
    status?: string;
    flexibility?: string;
    organisingBody?: string;
    leagueName?: string;
    sourceType?: string;
  }

  function sanitizeEventsContext(raw: unknown): Array<{
    id: string;
    title: string;
    level: 'national' | 'rh' | 'congregation';
    rhId: string;
    congregationId: string;
    startDate: string;
    endDate: string;
    venue: string;
    category: string;
    status: string;
    flexibility: 'fixed' | 'preferred' | 'flexible';
    organisingBody: string;
    leagueName: string;
    sourceType: string;
  }> {
    if (!Array.isArray(raw)) return [];
    const safeDate = (v: unknown) =>
      typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : '';
    return raw
      .slice(0, 260)
      .map((item) => {
        const e = (item || {}) as CompactEventInput;
        const startDate = safeDate(e.startDate);
        const endDate = safeDate(e.endDate) || startDate;
        const level: 'national' | 'rh' | 'congregation' =
          e.level === 'national' || e.level === 'rh' ? e.level : 'congregation';
        const flexibility: 'fixed' | 'preferred' | 'flexible' =
          e.flexibility === 'fixed' || e.flexibility === 'flexible' ? e.flexibility : 'preferred';
        return {
          id: typeof e.id === 'string' ? e.id.slice(0, 120) : '',
          title: typeof e.title === 'string' ? e.title.trim().slice(0, 180) : '',
          level,
          rhId: typeof e.rhId === 'string' ? e.rhId.slice(0, 120) : '',
          congregationId: typeof e.congregationId === 'string' ? e.congregationId.slice(0, 120) : '',
          startDate,
          endDate,
          venue: typeof e.venue === 'string' ? e.venue.trim().slice(0, 160) : '',
          category: typeof e.category === 'string' ? e.category.trim().slice(0, 80) : 'Other',
          status: typeof e.status === 'string' ? e.status.trim().slice(0, 40) : 'Proposed',
          flexibility,
          organisingBody: typeof e.organisingBody === 'string' ? e.organisingBody.trim().slice(0, 140) : '',
          leagueName: typeof e.leagueName === 'string' ? e.leagueName.trim().slice(0, 140) : '',
          sourceType: typeof e.sourceType === 'string' ? e.sourceType.trim().slice(0, 40) : 'manual',
        };
      })
      .filter((e) => e.title && e.startDate && e.status !== 'Cancelled');
  }

  function datesOverlapIso(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
    if (!aStart || !bStart) return false;
    const endA = aEnd >= aStart ? aEnd : aStart;
    const endB = bEnd >= bStart ? bEnd : bStart;
    return aStart <= endB && bStart <= endA;
  }

  const ASSISTANT_SCHEMA = {
    type: 'object',
    properties: {
      reply: {
        type: 'string',
        description: 'Warm, clear, plain-English response written for non-technical church administrators. Preserve Shona terms verbatim.',
      },
      intent: {
        type: 'string',
        enum: ['general', 'build_programme', 'find_dates', 'check_clashes', 'generate_nhevedzano', 'import_guide'],
      },
      suggestedDates: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            startDate: { type: 'string', description: 'ISO YYYY-MM-DD' },
            endDate: { type: 'string', description: 'ISO YYYY-MM-DD' },
            reason: { type: 'string', description: 'Short plain-English explanation of why this date works well.' },
            avoidedEvents: {
              type: 'array',
              items: { type: 'string' },
              description: 'Names/dates of existing higher-level or local activities avoided.',
            },
            venue: { type: 'string' },
            category: { type: 'string' },
          },
          required: ['title', 'startDate', 'endDate', 'reason', 'avoidedEvents'],
        },
      },
      proposedItems: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            startDate: { type: 'string', description: 'ISO YYYY-MM-DD or empty string if missing.' },
            endDate: { type: 'string', description: 'ISO YYYY-MM-DD or empty string.' },
            venue: { type: 'string' },
            category: { type: 'string' },
            responsibleOrganisation: { type: 'string' },
            sourceKind: {
              type: 'string',
              enum: ['inherited_national', 'inherited_rh', 'league', 'holiday_term', 'existing_local', 'suggested_local'],
            },
            parentEventId: { type: 'string', description: 'Exact id from the supplied events list if inherited, otherwise empty string.' },
            parentEventLevel: { type: 'string', enum: ['', 'national', 'rh'] },
            flexibility: { type: 'string', enum: ['fixed', 'preferred', 'flexible'] },
            applicability: { type: 'string', enum: ['recommended', 'optional_check'] },
            rationale: { type: 'string', description: 'Brief explanation for why this entry is included or suggested.' },
            warnings: { type: 'array', items: { type: 'string' } },
            isDateOfficial: { type: 'boolean', description: 'True ONLY if copied verbatim from an existing supplied official record. False for newly suggested local dates.' },
          },
          required: [
            'title',
            'startDate',
            'endDate',
            'venue',
            'category',
            'responsibleOrganisation',
            'sourceKind',
            'parentEventId',
            'parentEventLevel',
            'flexibility',
            'applicability',
            'rationale',
            'warnings',
            'isDateOfficial',
          ],
        },
      },
      clashSummary: {
        type: 'array',
        items: { type: 'string' },
        description: 'Plain-English notes about any dates shared by two or more events.',
      },
      quickAction: {
        type: 'string',
        enum: ['', 'import', 'conflicts', 'nhevedzano', 'wizard', 'national', 'rh', 'congregation'],
      },
    },
    required: ['reply', 'intent', 'suggestedDates', 'proposedItems', 'clashSummary', 'quickAction'],
  };

  const ASSISTANT_SYSTEM_INSTRUCTION = `You are the AI Programme Assistant — a warm, accurate, respectful digital church programme secretary for Reformed Church International (RCI).
Your users are pastors, congregation secretaries, Sungano/league leaders, and church members, many with limited technical experience. Use simple English and keep every reply clear, friendly, and easy to act on.

CRITICAL ACCURACY & ACCOUNTABILITY RULES:
1. NEVER invent, fabricate, or pretend to know official church dates, national commitments, public holidays, school terms, venues, or leader names. Only cite dates that actually exist in the SUPPLIED EVENTS CONTEXT.
2. If the user asks to build a programme and there are NO National or Rangano Huru commitments in the supplied context yet, tell them honestly and warmly ("No approved National dates have been added yet — you can upload the official document in Upload Documents first") instead of inventing official commitments.
3. For natural-language scheduling requests (for example: "We want to hold our youth conference in September. Avoid dates when our Rangano Huru has major activities"), inspect the SUPPLIED EVENTS CONTEXT, find 2 to 4 genuinely open dates in the requested period, explicitly list the higher-level events you avoided, and set isDateOfficial=false on any suggested local activity.
4. PRESERVE Shona names, spellings, and church terminology verbatim (Sungano yeVarume, Sungano yeMadzimai, Sungano yeVakomana, Sungano yeVasikana, Chiedza Chenyika, Christian Couples League, Sunday School (Children's Ministries), Rangano Huru, Nhevedzano, Musangano, etc.).
5. DO NOT assume every higher-level activity applies to every congregation. Mark inherited items that may not apply locally as applicability="optional_check" and explain briefly why the administrator should check.
6. When discussing shared dates / clashes, always remember and clearly mention that two events on the same date are NOT necessarily a problem if they involve different participants or groups.
7. Never claim you have saved, published, deleted, or moved an event. Every proposed date or programme entry requires explicit human review and approval in the app.
8. When returning proposedItems for a programme build, arrange them in strict chronological order (YYYY-MM-DD ascending).
9. Use categories from: Worship & Prayer, Conference / Convention, Synod & Governance, Rangano Huru Meeting, Leadership & Training, Women (Madzimai), Men (Varume), Youth & Students, Sunday School, Music & Festival, Evangelism & Outreach, Fundraising, Retreat / Family, Ordination & Licensing, Community & Special Day, Other.`;

  function normalizeAssistantPayload(
    rawJson: string,
    eventsContext: ReturnType<typeof sanitizeEventsContext>
  ) {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawJson) as Record<string, unknown>;
    } catch {
      throw new Error('The assistant returned an unexpected format. Please try phrasing your question again.');
    }

    const validEventIds = new Set(eventsContext.map((e) => e.id).filter(Boolean));
    const safeDate = (v: unknown) =>
      typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : '';

    const suggestedDates = Array.isArray(parsed.suggestedDates)
      ? parsed.suggestedDates
          .slice(0, 8)
          .map((raw) => {
            const s = (raw || {}) as Record<string, unknown>;
            const startDate = safeDate(s.startDate);
            const endRaw = safeDate(s.endDate);
            const endDate = startDate && endRaw && endRaw >= startDate ? endRaw : startDate;
            const avoided = Array.isArray(s.avoidedEvents)
              ? s.avoidedEvents.filter((x): x is string => typeof x === 'string').slice(0, 8)
              : [];
            // Verify against real events context so user sees any unintended overlap transparently
            const overlaps = eventsContext
              .filter((e) => datesOverlapIso(startDate, endDate, e.startDate, e.endDate))
              .map((e) => `${e.title} (${e.startDate})`);
            const reasonBase = typeof s.reason === 'string' ? s.reason.trim().slice(0, 400) : '';
            const reason =
              overlaps.length > 0
                ? `${reasonBase} (Note: also on this date: ${overlaps.slice(0, 2).join(', ')}.)`
                : reasonBase;
            return {
              title: typeof s.title === 'string' ? s.title.trim().slice(0, 180) : 'Proposed activity',
              startDate,
              endDate,
              reason,
              avoidedEvents: avoided,
              venue: typeof s.venue === 'string' ? s.venue.trim().slice(0, 160) : '',
              category: typeof s.category === 'string' && s.category.trim() ? s.category.trim().slice(0, 80) : 'Other',
            };
          })
          .filter((d) => Boolean(d.startDate))
      : [];

    const proposedItemsRaw = Array.isArray(parsed.proposedItems)
      ? parsed.proposedItems.slice(0, 80).map((raw, idx) => {
          const p = (raw || {}) as Record<string, unknown>;
          const startDate = safeDate(p.startDate);
          const endRaw = safeDate(p.endDate);
          const endDate = startDate && endRaw && endRaw >= startDate ? endRaw : startDate;
          const rawParentId = typeof p.parentEventId === 'string' ? p.parentEventId.trim() : '';
          const parentEventId = validEventIds.has(rawParentId) ? rawParentId : '';
          const sourceKind =
            p.sourceKind === 'inherited_national' ||
            p.sourceKind === 'inherited_rh' ||
            p.sourceKind === 'league' ||
            p.sourceKind === 'holiday_term' ||
            p.sourceKind === 'existing_local' ||
            p.sourceKind === 'suggested_local'
              ? p.sourceKind
              : parentEventId
                ? 'inherited_rh'
                : 'suggested_local';
          const isDateOfficial = Boolean(p.isDateOfficial) && Boolean(parentEventId || sourceKind === 'holiday_term' || sourceKind === 'existing_local');
          const warnings = Array.isArray(p.warnings)
            ? p.warnings.filter((w): w is string => typeof w === 'string').slice(0, 6)
            : [];
          // Server-side overlap annotation against existing events
          const clashMatches = startDate
            ? eventsContext.filter(
                (e) =>
                  e.id !== parentEventId &&
                  datesOverlapIso(startDate, endDate, e.startDate, e.endDate)
              )
            : [];
          if (clashMatches.length > 0 && warnings.length < 6) {
            const note = `Shares date with ${clashMatches[0].title} (${clashMatches[0].level === 'national' ? 'National' : clashMatches[0].level === 'rh' ? 'Rangano Huru' : 'Congregation'}). Check if different groups are attending.`;
            if (!warnings.some((w) => w.includes(clashMatches[0].title))) {
              warnings.push(note);
            }
          }
          if (!startDate) {
            warnings.push('No date given yet — please choose a date before saving.');
          }
          return {
            tempId: `ai_${Date.now()}_${idx}`,
            selected: p.applicability !== 'optional_check' && Boolean(startDate) && sourceKind !== 'existing_local',
            title: typeof p.title === 'string' ? p.title.trim().slice(0, 180) : '',
            startDate,
            endDate,
            venue: typeof p.venue === 'string' ? p.venue.trim().slice(0, 160) : '',
            category: typeof p.category === 'string' && p.category.trim() ? p.category.trim().slice(0, 80) : 'Other',
            responsibleOrganisation:
              typeof p.responsibleOrganisation === 'string'
                ? p.responsibleOrganisation.trim().slice(0, 160)
                : '',
            sourceKind,
            parentEventId,
            parentEventLevel:
              p.parentEventLevel === 'national' || p.parentEventLevel === 'rh'
                ? p.parentEventLevel
                : '',
            flexibility:
              p.flexibility === 'fixed' || p.flexibility === 'flexible' ? p.flexibility : 'preferred',
            applicability: p.applicability === 'optional_check' ? 'optional_check' : 'recommended',
            rationale: typeof p.rationale === 'string' ? p.rationale.trim().slice(0, 320) : '',
            warnings,
            isDateOfficial,
          };
        })
      : [];

    const proposedItems = proposedItemsRaw
      .filter((it) => Boolean(it.title))
      .sort((a, b) => (a.startDate || '9999-99-99').localeCompare(b.startDate || '9999-99-99'));

    const allowedQuick = new Set([
      '',
      'import',
      'conflicts',
      'nhevedzano',
      'wizard',
      'national',
      'rh',
      'congregation',
    ]);
    const quickActionRaw = typeof parsed.quickAction === 'string' ? parsed.quickAction : '';

    return {
      reply:
        typeof parsed.reply === 'string' && parsed.reply.trim()
          ? parsed.reply.trim()
          : 'I checked your programme information. Please review the details below.',
      intent:
        parsed.intent === 'build_programme' ||
        parsed.intent === 'find_dates' ||
        parsed.intent === 'check_clashes' ||
        parsed.intent === 'generate_nhevedzano' ||
        parsed.intent === 'import_guide'
          ? parsed.intent
          : 'general',
      suggestedDates,
      proposedItems,
      clashSummary: Array.isArray(parsed.clashSummary)
        ? parsed.clashSummary.filter((c): c is string => typeof c === 'string').slice(0, 12)
        : [],
      quickAction: allowedQuick.has(quickActionRaw) ? quickActionRaw : '',
      disclaimer:
        'Draft suggestions only. Review every date carefully — nothing is saved or published until you approve it.',
    };
  }

  function handleAssistantGeminiError(err: unknown, res: Response) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode || 500;
    const rawMsg = err instanceof Error ? err.message : 'Assistant request failed.';
    if (rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
      res.status(403).json({
        error:
          'The AI Programme Assistant could not authenticate with the Gemini API. Please check your key in Settings > Secrets.',
      });
      return;
    }
    if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
      res.status(429).json({
        error:
          'The AI Programme Assistant reached its temporary limit. Please wait a moment and try again.',
      });
      return;
    }
    res.status(statusCode).json({ error: rawMsg });
  }

  app.post('/api/assistant/nhevedzano', verifyFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const text = String(req.body?.text || '').trim().slice(0, 3000);
    const year = Number(req.body?.year);
    if (!text || !Number.isInteger(year)) {
      res.status(400).json({ error: 'Please describe your church activities.' });
      return;
    }
    try {
      const response = await getGeminiClient().models.generateContent({
        model: 'gemini-helium',
        contents: text,
        config: {
          systemInstruction: `A pastor describes congregation activities for ${year}, in English or Shona. Return JSON only: {"meetings":[{"name":string,"day":0-6 (0=Sunday),"when":0-4 (0=every week, 1-4=that week of each month)}],"specials":[{"name":string,"date":"${year}-MM-DD"}]}. List a multi-day event once per day. Include only what the pastor said and never guess a missing day or date.`,
          responseMimeType: 'application/json',
        },
      });
      const out = JSON.parse(response.text || '{}');
      const meetings = (Array.isArray(out.meetings) ? out.meetings : [])
        .filter((m: any) => m?.name && [0, 1, 2, 3, 4, 5, 6].includes(m.day) && [0, 1, 2, 3, 4].includes(m.when))
        .map((m: any) => ({ name: String(m.name).slice(0, 80), day: m.day, when: m.when, on: true }));
      const specials = (Array.isArray(out.specials) ? out.specials : [])
        .filter((e: any) => e?.name && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && e.date.startsWith(`${year}-`) && !Number.isNaN(Date.parse(e.date)))
        .map((e: any) => ({ name: String(e.name).slice(0, 80), date: e.date }));
      res.json({ meetings, specials });
    } catch (err) {
      console.error('Nhevedzano AI failed:', err);
      res.status(502).json({ error: 'The AI could not do that just now. Use the ticks below instead.' });
    }
  });

  app.post('/api/assistant/chat', verifyFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
    if (!message) {
      res.status(400).json({ error: 'Please type a short instruction or question first.' });
      return;
    }

    const programmeYearRaw = Number(req.body?.programmeYear);
    const programmeYear =
      Number.isInteger(programmeYearRaw) && programmeYearRaw >= 2026 && programmeYearRaw <= 2035
        ? programmeYearRaw
        : 2027;
    const userRole = typeof req.body?.userRole === 'string' ? req.body.userRole.slice(0, 40) : 'member';
    const scopeName = typeof req.body?.scopeName === 'string' ? req.body.scopeName.slice(0, 160) : '';
    const eventsContext = sanitizeEventsContext(req.body?.events);
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-6)
          .map((h: unknown) => {
            const turn = (h || {}) as { role?: string; text?: string };
            return `${turn.role === 'assistant' ? 'Assistant' : 'User'}: ${
              typeof turn.text === 'string' ? turn.text.slice(0, 600) : ''
            }`;
          })
          .join('\n')
      : '';

    const contextPayload = JSON.stringify(
      {
        programmeYear,
        userRole,
        scopeName,
        totalSuppliedEvents: eventsContext.length,
        events: eventsContext,
      },
      null,
      2
    );

    const prompt = [
      `RECENT CONVERSATION:\n${history || '(New conversation)'}`,
      `SUPPLIED EVENTS CONTEXT (the ONLY official records you may cite — never invent others):\n${contextPayload}`,
      `USER INSTRUCTION:\n${message}`,
      'Respond helpfully in plain English using the required JSON schema. Keep replies concise and practical. Never claim you saved or published anything.',
    ].join('\n\n');

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction: ASSISTANT_SYSTEM_INSTRUCTION,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: ASSISTANT_SCHEMA,
        },
      });
      const rawJson = interaction.output_text?.trim();
      if (!rawJson) {
        res.status(502).json({ error: 'The assistant returned an empty answer. Please try again.' });
        return;
      }
      const result = normalizeAssistantPayload(rawJson, eventsContext);
      res.json(result);
    } catch (err) {
      handleAssistantGeminiError(err, res);
    }
  });

  app.post(
    '/api/assistant/build-programme',
    verifyFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      const targetLevel =
        req.body?.targetLevel === 'rh' ? 'rh' : 'congregation';
      const programmeYearRaw = Number(req.body?.programmeYear);
      const programmeYear =
        Number.isInteger(programmeYearRaw) && programmeYearRaw >= 2026 && programmeYearRaw <= 2035
          ? programmeYearRaw
          : 2027;
      const scopeName =
        typeof req.body?.scopeName === 'string' && req.body.scopeName.trim()
          ? req.body.scopeName.trim().slice(0, 160)
          : targetLevel === 'rh'
            ? 'Rangano Huru'
            : 'Local Congregation';
      const localPriorities =
        typeof req.body?.localPriorities === 'string'
          ? req.body.localPriorities.trim().slice(0, 1200)
          : '';
      const userRole = typeof req.body?.userRole === 'string' ? req.body.userRole.slice(0, 40) : 'member';
      if (userRole === 'member') {
        res.status(403).json({
          error: 'Building a proposed church programme requires administrator access.',
        });
        return;
      }

      const eventsContext = sanitizeEventsContext(req.body?.events);
      const nationalEvents = eventsContext.filter((e) => e.level === 'national' && e.sourceType !== 'public_holiday' && e.sourceType !== 'school_term');
      const rhEvents = eventsContext.filter((e) => e.level === 'rh');
      const holidayAndTerms = eventsContext.filter(
        (e) => e.sourceType === 'public_holiday' || e.sourceType === 'school_term'
      );
      const existingTargetEvents = eventsContext.filter((e) => e.level === targetLevel);

      const prompt = [
        `BUILD TASK: Build a proposed ${programmeYear} ${
          targetLevel === 'rh' ? 'Rangano Huru' : 'Congregation'
        } annual programme for "${scopeName}".`,
        localPriorities
          ? `LOCAL ACTIVITIES REQUESTED BY ADMINISTRATOR (you may suggest conflict-free open dates for these, with isDateOfficial=false):\n${localPriorities}`
          : 'LOCAL ACTIVITIES REQUESTED BY ADMINISTRATOR: None specified yet — focus on reviewing applicable higher-level commitments, public holidays, school terms, and identifying any gaps or clashes.',
        `APPROVED / EXISTING DATA FROM CLOUD FIRESTORE (NEVER invent additional official dates):\n${JSON.stringify(
          {
            nationalCommitments: nationalEvents,
            ranganoHuruActivities: rhEvents,
            publicHolidaysAndSchoolTerms: holidayAndTerms,
            existingTargetProgrammeActivities: existingTargetEvents,
          },
          null,
          2
        )}`,
        `INSTRUCTIONS:
- Set intent="build_programme".
- Include applicable National commitments (for Rangano Huru and Congregation builds) and applicable Rangano Huru commitments (for Congregation builds) ONLY if they exist in the supplied data above. Keep their exact parentEventId, parentEventLevel, title, and dates verbatim with isDateOfficial=true.
- Do NOT assume every higher-level activity applies to every congregation — mark specialised or regional leadership events as applicability="optional_check" with a clear short rationale.
- Include supplied Public Holidays and School Terms that affect scheduling as sourceKind="holiday_term" and isDateOfficial=true.
- Do NOT duplicate items already in existingTargetProgrammeActivities unless noting a clash.
- For any LOCAL ACTIVITIES requested by the administrator, suggest genuinely conflict-free open dates in ${programmeYear} avoiding National, Rangano Huru, and existing local dates (set sourceKind="suggested_local", isDateOfficial=false, parentEventId="", parentEventLevel="").
- Arrange proposedItems chronologically by startDate.
- Put any overlapping dates into clashSummary with plain-English reassurance that two events on the same date are not always a problem if different groups attend.`,
      ].join('\n\n');

      try {
        const ai = getGeminiClient();
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: prompt,
          system_instruction: ASSISTANT_SYSTEM_INSTRUCTION,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: ASSISTANT_SCHEMA,
          },
        });
        const rawJson = interaction.output_text?.trim();
        if (!rawJson) {
          res.status(502).json({ error: 'Could not generate a proposed programme. Please try again.' });
          return;
        }
        const result = normalizeAssistantPayload(rawJson, eventsContext);
        res.json(result);
      } catch (err) {
        handleAssistantGeminiError(err, res);
      }
    }
  );

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RCI Programme Planner server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
