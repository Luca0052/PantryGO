export interface ProcessReceiptResult {
  readonly receiptId: string;
  readonly status: 'needs_review' | 'confirmed';
  readonly itemCount?: number;
}

export interface ReceiptParserPort {
  processUploadedReceipt(receiptId: string, householdId: string): Promise<ProcessReceiptResult>;
}
