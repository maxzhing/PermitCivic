import { NextResponse } from "next/server";
import { getSampleDoc } from "@/lib/sampleDocs";
import { LOCAL_OCR_THRESHOLD, type ExtractResult } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Vercel rejects request bodies over 4.5 MB on serverless functions. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

function result(text: string, pageCount: number, title: string, source: ExtractResult["source"]): ExtractResult {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  // Count characters a reader could select, ignoring whitespace and scan noise.
  const charCount = normalized.replace(/\s+/g, "").length;
  return { text: normalized, pageCount, charCount, needsLocalOCR: charCount < LOCAL_OCR_THRESHOLD, title, source };
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";

  // Built-in sample document --------------------------------------------------
  if (contentType.includes("application/json")) {
    let sampleDocId: unknown;
    try {
      ({ sampleDocId } = (await request.json()) as { sampleDocId?: unknown });
    } catch {
      return NextResponse.json({ error: "Send JSON like { \"sampleDocId\": \"zta-26-06\" }." }, { status: 400 });
    }
    const doc = typeof sampleDocId === "string" ? getSampleDoc(sampleDocId) : undefined;
    if (!doc) {
      return NextResponse.json({ error: "Unknown sample document. Use zta-26-06, dhca-class3 or scanned-variance." }, { status: 404 });
    }
    return NextResponse.json(result(doc.text, doc.pageCount, doc.title, "sample"));
  }

  // Uploaded PDF ------------------------------------------------------------------
  if (!contentType.includes("multipart/form-data")) {
    return NextResponse.json({ error: "Upload a PDF as multipart/form-data in the \"file\" field." }, { status: 415 });
  }

  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return NextResponse.json({ error: "The upload could not be read. Try the file again." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file found in the \"file\" field." }, { status: 400 });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: "PDFs up to 4 MB can be read here. Split larger filings and upload the relevant pages." }, { status: 413 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  // "%PDF" magic bytes: reject anything that is not a PDF before handing it to the parser.
  if (bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46) {
    return NextResponse.json({ error: "That file is not a PDF. Upload a .pdf file." }, { status: 415 });
  }

  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: bytes });
  try {
    const parsed = await parser.getText({ pageJoiner: "" });
    const title = file.name.replace(/\.pdf$/i, "").slice(0, 160) || "Uploaded PDF";
    return NextResponse.json(result(parsed.text ?? "", parsed.total ?? 0, title, "upload"));
  } catch (err) {
    console.warn("[extract-pdf] parse failed:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "This PDF could not be parsed. It may be encrypted or damaged; try exporting it again." },
      { status: 422 },
    );
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
