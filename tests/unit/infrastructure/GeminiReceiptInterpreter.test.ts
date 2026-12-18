import {
  GEMINI_RECEIPT_RESPONSE_SCHEMA,
  GeminiReceiptInterpreter,
  isDisposableBagLine,
  validateParsedPayload,
} from '../../../supabase/functions/process-receipt/interpreter';

describe('GeminiReceiptInterpreter & receipt payload validation', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('should_parse_full_argentine_receipt_with_gemini_2_5_schema_and_skip_thought_parts', async () => {
    // Arrange
    const mockJsonPayload = {
      merchant: 'Coto CICSA',
      purchase_date: '2026-12-18',
      raw_text: 'LECH ENT LS 1L\n0,435 KG X QUESO CREM\nFID MATARAZ SPAG 500G',
      items: [
        {
          raw_line: 'LECH ENT LS 1L',
          name: 'Leche entera 1L',
          quantity: 2,
          unit: 'L',
          location: 'fridge',
          price: 3100,
          confidence: 0.96,
        },
        {
          raw_line: '0,435 KG X QUESO CREM',
          name: 'Queso cremoso',
          quantity: 0.435,
          unit: 'kg',
          location: 'fridge',
          price: 3567,
          confidence: 0.92,
        },
        {
          raw_line: 'FID MATARAZ SPAG 500G',
          name: 'Fideos tallarines 500g',
          quantity: 1,
          unit: 'paquete',
          location: 'pantry',
          price: 1850,
          confidence: 0.94,
        },
      ],
    };

    const fetchMock = jest.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                { text: 'Analizando los renglones del ticket...', thought: true },
                { text: '```json\n' + JSON.stringify(mockJsonPayload) + '\n```' },
              ],
            },
          },
        ],
      }),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const interpreter = new GeminiReceiptInterpreter(
      'test-gemini-key',
      'gemini-2.5-flash',
      'https://generativelanguage.googleapis.com/v1beta',
      30_000,
    );
    const sampleBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);

    // Act
    const parsed = await interpreter.interpret(sampleBytes, 'image/jpeg');

    // Assert
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as unknown as [
      string,
      { headers: Record<string, string>; body: string },
    ];
    expect(requestUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(requestInit.headers['x-goog-api-key']).toBe('test-gemini-key');

    const sentBody = JSON.parse(requestInit.body) as {
      generationConfig: {
        responseMimeType: string;
        responseSchema: unknown;
        thinkingConfig?: { thinkingBudget: number };
      };
    };
    expect(sentBody.generationConfig.responseMimeType).toBe('application/json');
    expect(sentBody.generationConfig.responseSchema).toEqual(GEMINI_RECEIPT_RESPONSE_SCHEMA);
    expect(sentBody.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 512 });

    expect(parsed.merchant).toBe('Coto CICSA');
    expect(parsed.purchase_date).toBe('2026-12-18');
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[1]).toMatchObject({
      name: 'Queso cremoso',
      quantity: 0.435,
      unit: 'kg',
      location: 'fridge',
    });
  });

  it('should_filter_non_product_summary_lines_and_default_missing_quantity_to_one', () => {
    // Arrange
    const rawCandidate = {
      merchant: 'Carrefour Express',
      purchase_date: '2026-12-18',
      raw_text: 'YERBA PLAYADITO 1KG\nSUBTOTAL\nDTO 2DA UNID\nTOTAL',
      items: [
        {
          raw_line: 'YERBA PLAYADITO 1KG',
          name: 'Yerba mate 1kg',
          quantity: null,
          unit: null,
          location: 'pantry',
          price: 4200,
          confidence: 0.91,
        },
        {
          raw_line: 'SUBTOTAL 4200.00',
          name: 'Subtotal',
          quantity: 1,
          unit: 'unidad',
          location: 'other',
          price: 4200,
          confidence: 0.99,
        },
        {
          raw_line: 'DTO 2DA UNID -500.00',
          name: 'Descuento 2da unidad',
          quantity: 1,
          unit: 'unidad',
          location: 'other',
          price: 500,
          confidence: 0.95,
        },
        {
          raw_line: 'TOTAL A PAGAR 3700.00',
          name: 'Total',
          quantity: 1,
          unit: 'unidad',
          location: 'other',
          price: 3700,
          confidence: 0.99,
        },
      ],
    };

    // Act
    const validated = validateParsedPayload(rawCandidate);

    // Assert
    expect(validated.items).toHaveLength(1);
    expect(validated.items[0]).toMatchObject({
      name: 'Yerba mate 1kg',
      quantity: 1,
      unit: 'unidad',
      location: 'pantry',
    });
    expect(isDisposableBagLine('Bolsa camiseta')).toBe(true);
    expect(isDisposableBagLine('Bolsa de papas congeladas')).toBe(false);
  });

  it('should_throw_provider_http_status_code_on_upstream_error', async () => {
    // Arrange
    const fetchMock = jest.fn(async () => ({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'Quota exceeded' } }),
    }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const interpreter = new GeminiReceiptInterpreter(
      'test-gemini-key',
      'gemini-2.5-flash',
      'https://generativelanguage.googleapis.com/v1beta',
      30_000,
    );

    // Act & Assert
    await expect(interpreter.interpret(new Uint8Array([1, 2, 3]), 'image/jpeg')).rejects.toThrow(
      'OCR_PROVIDER_HTTP_429',
    );
  });
});
