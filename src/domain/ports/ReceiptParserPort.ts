export interface ProcessReceiptResult {
  readonly receiptId: string;
  readonly status: 'needs_review' | 'confirmed';
  readonly itemCount?: number;
}

export interface ProcessReceiptImageSource {
  readonly localUri?: string | null;
  readonly base64Data?: string | null;
}

export interface ProcessUploadedReceiptOptions {
  readonly localUri?: string | null;
  readonly base64Data?: string | null;
  readonly images?: readonly ProcessReceiptImageSource[];
}

export interface ReceiptParserPort {
  processUploadedReceipt(
    receiptId: string,
    householdId: string,
    options?: ProcessUploadedReceiptOptions,
  ): Promise<ProcessReceiptResult>;
}
