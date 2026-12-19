import {
  OcrReceiptObservation,
  parseArgentineReceiptFromOcr,
  stitchHorizontalRows,
} from '../../../src/domain/services/ArgentineReceiptParser';

describe('ArgentineReceiptParser', () => {
  it('should_stitch_left_product_and_right_price_columns_using_xy_bounding_boxes', () => {
    // Arrange: ML Kit often detects the left column block and right price column block separately
    const observation: OcrReceiptObservation = {
      fullText: 'LECH ENT 1L\nFID MATARAZ 500G\n1.550,00\n1.850,00',
      lines: [
        // Left column block
        {
          text: 'LECH ENT 1L',
          left: 20,
          top: 100,
          right: 260,
          bottom: 128,
          hasBox: true,
          confidence: null,
        },
        {
          text: 'FID MATARAZ 500G',
          left: 22,
          top: 140,
          right: 300,
          bottom: 168,
          hasBox: true,
          confidence: null,
        },
        // Right price column block (slightly tilted Y by +4px)
        {
          text: '1.550,00',
          left: 420,
          top: 104,
          right: 540,
          bottom: 132,
          hasBox: true,
          confidence: null,
        },
        {
          text: '1.850,00',
          left: 420,
          top: 143,
          right: 540,
          bottom: 171,
          hasBox: true,
          confidence: null,
        },
      ],
    };

    // Act
    const rows = stitchHorizontalRows(observation);
    const parsed = parseArgentineReceiptFromOcr(observation);

    // Assert
    expect(rows).toHaveLength(2);
    expect(rows[0]!.text).toBe('LECH ENT 1L  1.550,00');
    expect(rows[1]!.text).toBe('FID MATARAZ 500G  1.850,00');

    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      name: 'Leche entera 1L',
      price: 1550,
      location: 'fridge',
      isSelectedByDefault: true,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Fideos Matarazzo 500g',
      price: 1850,
      unit: 'paquete',
      location: 'pantry',
      isSelectedByDefault: true,
    });
  });

  it('should_parse_complete_argentine_supermarket_ticket_with_multipliers_weighables_and_abbreviations', () => {
    // Arrange
    const rawTicket = [
      'COTO CICSA',
      'CUIT 30-54808315-6',
      'IVA RESPONSABLE INSCRIPTO',
      'FECHA: 18/12/2026  HORA: 19:22',
      '--------------------------------',
      '2 x 1.550,00',
      'LECH ENT LS SCH 1L        3.100,00',
      'QUES CREM LA PAULINA',
      '0,435 kg x 8.200,00       3.567,00',
      'FID MATARAZ SPAG 500G     1.850,00',
      'MEDALL POLL CONG          3.890,00',
      'DTO 2DA UNID               -500,00',
      'BOLS CAMIS                  120,00',
      'SUBTOTAL                 12.027,00',
      'TOTAL A PAGAR            12.027,00',
      'TARJETA VISA DEBITO      12.027,00',
      'CAE 74512345678901',
      'LECHE GRATIS PROXIMA COMPRA  999,00',
    ].join('\n');

    const observation: OcrReceiptObservation = {
      fullText: rawTicket,
      lines: [],
    };

    // Act
    const parsed = parseArgentineReceiptFromOcr(observation);

    // Assert
    expect(parsed.merchant).toBe('COTO CICSA');
    expect(parsed.purchaseDate).toBe('2026-12-18');
    expect(parsed.items).toHaveLength(5);

    expect(parsed.items[0]).toMatchObject({
      name: 'Leche entera La Serenísima 1L',
      quantity: 2,
      unit: 'unidad',
      price: 3100,
      location: 'fridge',
      isSelectedByDefault: true,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Queso cremoso la Paulina',
      quantity: 0.435,
      unit: 'kg',
      price: 3567,
      location: 'fridge',
      isSelectedByDefault: true,
    });
    expect(parsed.items[2]).toMatchObject({
      name: 'Fideos Matarazzo spaghetti 500g',
      quantity: 1,
      unit: 'paquete',
      price: 1850,
      location: 'pantry',
      isSelectedByDefault: true,
    });
    expect(parsed.items[3]).toMatchObject({
      name: 'Medallones pollo congelado',
      quantity: 1,
      unit: 'paquete',
      price: 3890,
      location: 'freezer',
      isSelectedByDefault: true,
    });
    expect(parsed.items[4]).toMatchObject({
      name: 'Bolsa camiseta',
      quantity: 1,
      price: 120,
      location: 'other',
      isSelectedByDefault: false,
    });
  });

  it('should_classify_frozen_bagged_food_as_freezer_instead_of_disposable_bag', () => {
    // Arrange
    const observation: OcrReceiptObservation = {
      fullText: 'BOLSA DE PAPAS CONGELADAS   4.200,00',
      lines: [],
    };

    // Act
    const parsed = parseArgentineReceiptFromOcr(observation);

    // Assert
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      location: 'freezer',
      isSelectedByDefault: true,
      price: 4200,
    });
  });

  it('should_parse_real_carrefour_inc_sa_factura_b_screenshot_ignoring_headers_ocr_typos_and_tax_footer', () => {
    // Arrange: exact OCR output observed on Android ML Kit for a real Carrefour (INC SA) receipt
    const realTicket = [
      '10:31',
      'Infobae',
      '015 SAN HARTIN',
      'AV.SAN MARTIN 420',
      'INC SA- CUIT Nro:30-68731043-4',
      'IBCM 30-68731043-4',
      'Intcto acttvtdsd comerctal: 11/30/1995',
      'ORIENTACION AL CONSLMIDOR',
      'SAN HARTIN',
      'CELU 11-6655-7030 / 0-s00-666-1518',
      'IVA RESPONSABLE INSCRIPTO',
      'FACTURA B (Cod.006)',
      '-----------------------------------------',
      'P.V. Nro.:14335          Nro T. 00142012',
      'Fecha 06/11/24           Hora 16:05:47',
      'Caja 0012                Cajero/a: ANALIA MAR',
      '-----------------------------------------',
      'MINES CESAR',
      'AV. SAN JUAN 3145 3 C',
      'DNI: 98765432',
      'Consumidor final',
      '-----------------------------------------',
      'Bebidas',
      'GASEOSA COLA REGULAR COCA COLA LATA X 35',
      '1 x 1500,00 (21.00%)-[16.37%]          1500.00',
      '7790895000232',
      'CERVEZA DUNKEL MECKLENBURGER X 500 CC',
      '1 x 1190,00 (21.00%)-[15.30%]          1190.00',
      '4015042111214',
      '-----------------------------------------',
      'SUBTOTAL SIN DESCUENTOS          $ 2690,00',
      '=========================================',
      'T O T A L                   $        2690.00',
      '=========================================',
      'REGIMEN DE TRANSPARENCIA FISCAL AL CONSUMIDOR',
      'IVA Contenido                      427.59',
      'Otros tributos nac. que inciden en el precio',
      'Imp.Internos importados            141.11',
      'LOS IMPUESTOS INFORMADOS SON SOLO LOS QUE',
      'CORRESPONDEN A NIVEL NACIONAL',
      'Pago EFECTIVO                    $ 2690,00',
      'Suma de sus pagos                  2690.00',
      'FACTURA ELECTRONICA',
      'CAE 74454216986289       Vto: 16/11/24',
    ].join('\n');

    // Act
    const parsed = parseArgentineReceiptFromOcr({ fullText: realTicket, lines: [] });

    // Assert
    expect(parsed.merchant).toBe('Carrefour');
    expect(parsed.purchaseDate).toBe('2024-11-06');
    expect(parsed.items).toHaveLength(2);

    expect(parsed.items[0]).toMatchObject({
      name: 'Gaseosa cola regular Coca Cola lata',
      quantity: 1,
      unit: 'unidad',
      price: 1500,
      location: 'pantry',
      isSelectedByDefault: true,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Cerveza dunkel Mecklenburger 500ml',
      quantity: 1,
      unit: 'unidad',
      price: 1190,
      location: 'pantry',
      isSelectedByDefault: true,
    });
  });
});
