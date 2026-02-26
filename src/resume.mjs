// src/resume.mjs — parse resume from PDF, text file, or raw string

import fs from 'node:fs';
import path from 'node:path';

/**
 * Load resume text from a file path or raw string.
 * Supports: .pdf, .txt, .md, or plain string input.
 */
export async function loadResume(input) {
  if (!input) return null;

  // Raw string (not a file path)
  if (!fs.existsSync(input)) {
    return { text: input.trim(), source: 'raw' };
  }

  const ext = path.extname(input).toLowerCase();

  if (ext === '.pdf') {
    return { text: await parsePdf(input), source: input };
  }

  // .txt / .md / anything else
  const text = fs.readFileSync(input, 'utf8');
  return { text: text.trim(), source: input };
}

async function parsePdf(filePath) {
  try {
    // Dynamic import — pdf-parse is optional
    const pdfParse = (await import('pdf-parse')).default;
    const buffer   = fs.readFileSync(filePath);
    const data     = await pdfParse(buffer);
    return data.text.trim();
  } catch (err) {
    if (err.code === 'ERR_MODULE_NOT_FOUND' || err.message?.includes('Cannot find')) {
      throw new Error(
        'pdf-parse is required to read PDF resumes.\n' +
        'Run: npm install pdf-parse\n' +
        'Or pass a .txt file instead.'
      );
    }
    throw err;
  }
}

/** Truncate resume text to a reasonable token budget (~3000 words) */
export function trimResume(text, maxChars = 12_000) {
  if (!text || text.length <= maxChars) return text;
  return text.slice(0, maxChars) + '\n…(truncated)';
}
