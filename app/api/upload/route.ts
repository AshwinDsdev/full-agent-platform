import { NextResponse } from 'next/server';
import { ingestDocuments } from '../../../lib/chromadb';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const PDFParser = require("pdf2json");

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get('file') as File;
    const userId = formData.get('userId') as string || 'default_user';

    if (!file) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    // Convert File to Buffer
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Parse PDF using pdf2json
    const textContent = await new Promise<string>((resolve, reject) => {
      const pdfParser = new PDFParser(null, 1); // 1 = pure text mode
      
      pdfParser.on("pdfParser_dataError", (errData: any) => reject(errData.parserError));
      pdfParser.on("pdfParser_dataReady", () => {
        resolve(pdfParser.getRawTextContent());
      });
      
      pdfParser.parseBuffer(buffer);
    });

    // Ingest into ChromaDB
    const chunksCount = await ingestDocuments(textContent, {
      source: file.name,
      userId: userId,
      uploadedAt: new Date().toISOString()
    });

    return NextResponse.json({ 
      success: true, 
      message: `File processed successfully. Extracted ${chunksCount} chunks.`,
      filename: file.name
    });
  } catch (error: any) {
    console.error('Upload API Error:', error);
    return NextResponse.json({ error: error.message || 'Error processing file' }, { status: 500 });
  }
}
