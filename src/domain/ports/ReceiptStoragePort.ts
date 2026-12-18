export interface UploadReceiptImageInput {
  readonly householdId: string;
  readonly receiptKey: string;
  readonly localUri: string;
  readonly mimeType: string;
  readonly base64Data?: string | null;
}

export interface ReceiptStoragePort {
  uploadPrivateImage(input: UploadReceiptImageInput): Promise<string>;
  createSignedViewUrl(storagePath: string, expiresInSeconds: number): Promise<string>;
  deleteImage(storagePath: string): Promise<void>;
}
