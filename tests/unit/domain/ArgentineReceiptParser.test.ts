import {
  applyCropToOcrObservation,
  OcrReceiptObservation,
  parseArgentineReceiptFromMultiOcr,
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

  it('should_parse_real_coto_meat_weighables_receipt_and_ignore_sub_tray_scale_barcodes', () => {
    // Arrange: exact 8-cut Coto butcher receipt with sub-tray 14-digit scale barcodes
    const cotoMeatTicket = [
      'Cant./Precio Unit.',
      'Descripcion (%IVA)[%BI]             IMPORTE',
      '--------------------------------------------',
      '0,665 x 11599,90',
      '=CUADRIL NOVILLITO X KG',
      '0000042317 02542317006651           7713,93',
      '0,965 x 2799,90',
      '=HUESO CON CARNE NOVILLITO X KG',
      '0000000011 02500011009651           2701,90',
      '3,720 x 3299,90',
      '=CHULETA DE JAMON DE CERDO X KG',
      '0000017414 0000000000000           12275,63',
      '1.085 x 02517414010856',
      '1.510 x 02517414015103',
      '1.125 x 02517414011259',
      '1,980 x 9199,90',
      '=PALETA ESTANCIA X KG',
      '0000047984 0000000000000           18215,81',
      '0.720 x 02547984007208',
      '0.735 x 02547984007352',
      '0.525 x 02547984005259',
      '0,825 x 8799,90',
      '=TORTUGUITA NOVILLITO X KG',
      '0000042294 02542294008259           7259,92',
      '1,300 x 8699,90',
      '=ROAST BEEF ESTANCIA X KG',
      '0000047985 0000000000000           11309,87',
      '0.735 x 02547985007351',
      '0.565 x 02547985005654',
      '0,875 x 10999,90',
      '=BOLA DE LOMO ESTANCIA X KG',
      '0000047993 02547993008753           9624,91',
      '1,945 x 6799,90',
      '=OSOBUCO DE GARRON NOVILLITO X KG',
      '0000041463 0000000000000           13225,80',
      '0.660 x 02541463006607',
      '0.695 x 02541463006959',
      '0.590 x 02541463005907',
    ].join('\n');

    // Act
    const parsed = parseArgentineReceiptFromOcr({ fullText: cotoMeatTicket, lines: [] });

    // Assert
    expect(parsed.items).toHaveLength(8);
    expect(parsed.items[0]).toMatchObject({
      name: 'Cuadril novillito',
      quantity: 0.665,
      unit: 'kg',
      price: 7713.93,
      location: 'fridge',
    });
    expect(parsed.items[2]).toMatchObject({
      name: 'Chuleta de jamón de cerdo',
      quantity: 3.72,
      unit: 'kg',
      price: 12275.63,
      location: 'fridge',
    });
    expect(parsed.items[5]).toMatchObject({
      name: 'Roast beef estancia',
      quantity: 1.3,
      unit: 'kg',
      price: 11309.87,
      location: 'fridge',
    });
    expect(parsed.items[7]).toMatchObject({
      name: 'Osobuco de garrón novillito',
      quantity: 1.945,
      unit: 'kg',
      price: 13225.8,
      location: 'fridge',
    });
    for (const item of parsed.items) {
      expect(item.unit).toBe('kg');
      expect(item.location).toBe('fridge');
      expect(item.price).toBeLessThan(100_000);
    }
  });

  it('should_parse_real_coto_grocery_receipt_with_plu_ean_price_rows_and_ocr_quirks', () => {
    // Arrange: real ML Kit OCR output from a Coto grocery ticket with OCR quirks & discounts
    const cotoGroceryTicket = [
      'SOPA NISSINRAME N CARNE PAQ 85 GM',
      '0000210922 07891079012215',
      'MERCADO PAGO 25  3931,20',
      '6,000 x 950,00  -982,80',
      'MORIXE',
      '000059478 07790199604747',
      'MERCADO PAGO 25%-V MI  5700.00',
      'SAL FINA CELUSAL CORREDIZAPAQ 500 GRM',
      '0000011362 07790072001014  1325, O0',
      '10 *258 MARCAS  [AJ  -331,25',
      'GALL.CRACKERS CLASICAMAZZEI PAQ 330 GR',
      '0000547437 07841503001513  1999,99',
      'MERCADO PAGO 25X-V [M]  -500,00',
      'POLENTAMORIXE PAQ 500 GRH',
      '0000484428 07790199603207  789,99',
      'MERCADO PAGO 25X -V [MJ  -197,50',
      '=HARINA PAN CASERO PUREZACON LEVADURA PAQ 1 KEM',
      '0000256 101 07792180004901  1106,00',
      "KETCHUPD 'FIESTA DOY 220 GRM",
      '0000568137 07791620187631  1131, 00',
      'MERCADO PAGO 25% - V [M)  -282,75',
      '2,000 x 1945,00',
      'UNION GANADERA',
      '0000580671 07798260740134  3890,00',
      '2 *UNION GANA.35X  [AJ  -1370,06',
      'SUBTOT. SIN DESCUENTOS  221101,69',
      'DESCUENTOS POR PROMOCIONES  -37973,54',
      'PERCEPCIONES:',
      'TOTAL  183128, 15',
      'MERCADO PAG  183128, 15',
      'SU VUELT0  0,00',
      '1 *2X1 LACTEOS  4701,00',
      '10 *25% MARCAS  4209,50',
      'TOT.AHORR0  37973,54',
    ].join('\n');

    // Act
    const parsed = parseArgentineReceiptFromOcr({ fullText: cotoGroceryTicket, lines: [] });

    // Assert: recovers all 8 products with cleaned names and canonical 13-digit EANs, rejecting promos & subtotals
    expect(parsed.items).toHaveLength(8);
    expect(parsed.items.map((item) => item.name)).toEqual([
      'Sopa Nissin ramen carne 85g',
      'Morixe',
      'Sal fina Celusal corrediza 500g',
      'Galletitas crackers clásica Mazzei 330g',
      'Polenta Morixe 500g',
      'Harina pan casero Pureza con levadura 1kg',
      "Ketchup d'fiesta 220g",
      'Union ganadera',
    ]);
    expect(parsed.items[0]).toMatchObject({ barcode: '7891079012215', unit: 'paquete' });
    expect(parsed.items[1]).toMatchObject({ quantity: 6, unit: 'unidad', price: 5700 });
    expect(parsed.items[2]).toMatchObject({
      price: 1325,
      unit: 'paquete',
      barcode: '7790072001014',
    });
    expect(parsed.items[3]).toMatchObject({ price: 1999.99, unit: 'paquete' });
    expect(parsed.items[5]).toMatchObject({ price: 1106, unit: 'paquete' });
    expect(parsed.items[6]).toMatchObject({ price: 1131 });
    expect(parsed.items[7]).toMatchObject({ quantity: 2, unit: 'unidad', price: 3890 });
  });

  it('should_merge_items_with_identical_name_and_unit_price_while_keeping_different_prices_separate', () => {
    // Arrange: Case 1 — exact chino autoservicio receipt with 2X @19.00 + repeated $19 + varied Fiamblelia prices
    const chinoReceipt = [
      'CUIT: 20-94021539-1',
      'TEL. 4227-3794',
      'IVA RESP. INSCRIPTO',
      'P.V.: 0001',
      'No.T.  00131577',
      '30/03/2017  JUE 11:55',
      '2X  @19.00',
      'LA SENISIMA      $38.00',
      'LA SENISIMA      $19.00',
      'LA SENISIMA      $19.00',
      'OKEBON LECHE     $21.00',
      'FIAMBLELIA       $55.80',
      'FIAMBLELIA       $48.45',
      'FIAMBLELIA       $37.18',
      'FIAMBLELIA       $57.20',
      '4X  @5.00',
      'FIAMBLELIA       $20.00',
      'TOTAL           $315.63',
      'EFECTIVO        $315.63',
      'ORIENT.AL CONS.BS.AS.',
      'CAJERO 1            #01',
    ].join('\n');

    // Act
    const parsedChino = parseArgentineReceiptFromOcr({ fullText: chinoReceipt, lines: [] });

    // Assert Case 1: 4x La senisima ($19 c/u -> $76), 1x Okebon leche, and 5 distinct Fiamblelia rows
    expect(parsedChino.purchaseDate).toBe('2017-03-30');
    expect(parsedChino.items).toHaveLength(7);
    expect(parsedChino.items[0]).toMatchObject({
      name: 'La senisima',
      quantity: 4,
      unit: 'unidad',
      price: 76,
      location: 'fridge',
    });
    expect(parsedChino.items[1]).toMatchObject({
      name: 'Okebon leche',
      quantity: 1,
      price: 21,
    });
    const fiamblelias = parsedChino.items.filter((item) => item.name === 'Fiamblelia');
    expect(fiamblelias).toHaveLength(5);
    expect(fiamblelias.map((f) => ({ qty: f.quantity, price: f.price }))).toEqual([
      { qty: 1, price: 55.8 },
      { qty: 1, price: 48.45 },
      { qty: 1, price: 37.18 },
      { qty: 1, price: 57.2 },
      { qty: 4, price: 20 },
    ]);

    // Arrange: Case 2 — without 2X prefix, a $38 single item stays separate from two $19 items
    const mixedPricesReceipt = [
      'LA SENISIMA      $38.00',
      'LA SENISIMA      $19.00',
      'LA SENISIMA      $19.00',
      'TOTAL            $76.00',
    ].join('\n');

    // Act
    const parsedMixed = parseArgentineReceiptFromOcr({ fullText: mixedPricesReceipt, lines: [] });

    // Assert Case 2
    expect(parsedMixed.items).toHaveLength(2);
    expect(parsedMixed.items[0]).toMatchObject({
      name: 'La senisima',
      quantity: 1,
      price: 38,
    });
    expect(parsedMixed.items[1]).toMatchObject({
      name: 'La senisima',
      quantity: 2,
      price: 38,
    });
  });

  it('should_parse_real_easy_cencosud_receipt_without_dropping_caja_or_shifting_quantities', () => {
    // Arrange: exact ML Kit OCR text from Easy Palermo (Cencosud) receipt
    const easyRawText = [
      '7:47  2.35',
      'KB/s al86',
      'Clarin.com  X',
      'easy)',
      'Cencosud',
      'EASY PALERMO',
      '29/12/2024 15:43:49 NRO.COMP: 08353-00124170',
      'NRO.T  3106 NR  CAIEDAA;4',
      'NOn CKET: 144  417961',
      'COND  CONTADO',
      'FACTURA B',
      'ORTGINAL (Cod. 006)',
      'Consumidor Final',
      'CAJA PLASTICA PARA ZAPATOS X3 (21,00)  39.600,00',
      '4x9.900,007 7791231103174',
      'OFF! FAMILY AEROSOL 165ML (21,00)  12.990,00',
      '2x6.495,00 7790520009494',
      'POQ SET 8 COLGADORES MADERA GRADO C. (2s 0',
      '1x11.995,00 / 2082004201414',
      'SUBTOTAL SIN DESCUENTOS  64.585,00',
      'TOTAL  64.585,00',
      'REGIMEN DE TRANSPARENCIA FISCAL AL CONSUMIDOR',
      'IVA Contenido  11.208,97',
    ].join('\n');

    // Act
    const parsed = parseArgentineReceiptFromOcr({ fullText: easyRawText, lines: [] });

    // Assert
    expect(parsed.purchaseDate).toBe('2024-12-29');
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[0]).toMatchObject({
      name: 'Caja plastica para zapatos x3',
      barcode: '7791231103174',
      quantity: 4,
      unit: 'unidad',
      price: 39600,
      location: 'other',
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Off! family aerosol 165ml',
      barcode: '7790520009494',
      quantity: 2,
      unit: 'unidad',
      price: 12990,
      location: 'other',
    });
    expect(parsed.items[2]).toMatchObject({
      name: 'Poq set 8 colgadores madera grado c',
      barcode: '2082004201414',
      quantity: 1,
      unit: 'unidad',
      price: 11995,
      location: 'other',
    });
  });

  it('should_deskew_tilted_2d_bounding_boxes_and_filter_edge_screenshot_chrome', () => {
    // Arrange: 4.5-degree tilted receipt (slope = +0.08 -> right prices shifted +36px > normal 16px tolerance)
    // plus Android status bar at top edge and share bar at bottom edge
    const lines = [
      { text: '7:47', left: 10, top: 2, right: 60, bottom: 20, hasBox: true, confidence: 0.99 },
      { text: '3.41 MB/s', left: 320, top: 2, right: 410, bottom: 20, hasBox: true, confidence: 0.99 },
      { text: 'CARREFOUR', left: 30, top: 80, right: 200, bottom: 104, hasBox: true, confidence: 0.95 },
      { text: 'LECHE ENTERA 1L', left: 20, top: 150, right: 220, bottom: 174, hasBox: true, confidence: 0.94 },
      { text: '1.550,00', left: 480, top: 186, right: 580, bottom: 210, hasBox: true, confidence: 0.94 },
      { text: 'ARROZ LARGO 1KG', left: 20, top: 240, right: 220, bottom: 264, hasBox: true, confidence: 0.94 },
      { text: '2.100,00', left: 480, top: 276, right: 580, bottom: 300, hasBox: true, confidence: 0.94 },
      { text: 'TOTAL', left: 20, top: 340, right: 120, bottom: 364, hasBox: true, confidence: 0.96 },
      { text: '3.650,00', left: 480, top: 378, right: 580, bottom: 402, hasBox: true, confidence: 0.96 },
      { text: 'Compartir', left: 60, top: 670, right: 180, bottom: 694, hasBox: true, confidence: 0.95 },
      { text: 'Guardar', left: 380, top: 670, right: 480, bottom: 694, hasBox: true, confidence: 0.95 },
    ];

    // Act
    const parsed = parseArgentineReceiptFromOcr({ fullText: '', lines });

    // Assert
    expect(parsed.merchant).toBe('CARREFOUR');
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      name: 'Leche entera 1L',
      price: 1550,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Arroz largo 1kg',
      price: 2100,
    });
  });

  it('should_cross_validate_arithmetic_repair_missing_comma_and_reconcile_against_total', () => {
    // Arrange Case 1: missing comma on curved right margin (3,720 x 3299,90 = 12275,63 vs OCR "1227563,00")
    const missingCommaTicket = [
      'COTO',
      '3,720 x 3299,90',
      '=CHULETA DE JAMON DE CERDO X KG',
      '0000017414 02517414010856  1227563,00',
    ].join('\n');

    const parsedMissingComma = parseArgentineReceiptFromOcr({
      fullText: missingCommaTicket,
      lines: [],
    });

    expect(parsedMissingComma.items).toHaveLength(1);
    expect(parsedMissingComma.items[0]).toMatchObject({
      quantity: 3.72,
      unit: 'kg',
      price: 12275.63,
      barcode: null, // Coto variable-weight 025... barcode rejected
    });

    // Arrange Case 2: corrupted right-column total ("2.990,00" missing leading "1") reconciled via TOTAL
    const corruptedTotalTicket = [
      'EASY PALERMO',
      'CAJA PLASTICA PARA ZAPATOS X3 (21,00)  39.600,00',
      '4x9.900,00 / 7791231103174',
      'OFF! FAMILY AEROSOL 165ML (21,00)  2.990,00',
      '2x6.495,00 / 7790520009494',
      'POQ SET 8 COLGADORES MADERA GRADO C. (21,00)  11.995,00',
      '1x11.995,00 / 2082004201414',
      'TOTAL  64.585,00',
    ].join('\n');

    const parsedReconciled = parseArgentineReceiptFromOcr({
      fullText: corruptedTotalTicket,
      lines: [],
    });

    expect(parsedReconciled.items).toHaveLength(3);
    expect(parsedReconciled.items[1]).toMatchObject({
      name: 'Off! family aerosol 165ml',
      quantity: 2,
      price: 12990,
      barcode: '7790520009494',
    });
    expect(parsedReconciled.items[1]!.confidence).toBeGreaterThanOrEqual(0.8);

    // Arrange Case 3: unresolvable arithmetic mismatch without TOTAL lowers confidence for review
    const inconsistentTicket = [
      'SUPERMERCADO PRUEBA',
      '2 x 500,00',
      'GALLETITAS SURTIDAS  2.500,00',
    ].join('\n');

    const parsedInconsistent = parseArgentineReceiptFromOcr({
      fullText: inconsistentTicket,
      lines: [],
    });

    expect(parsedInconsistent.items).toHaveLength(1);
    expect(parsedInconsistent.items[0]!.confidence).toBeLessThanOrEqual(0.65);
  });

  it('should_parse_real_sup_la_florida_dot_matrix_receipt_with_all_16_items_weighed_plu_and_clean_names', () => {
    // Arrange: exact ML Kit OCR text captured from Sup. La Florida dot-matrix receipt (with ~0.66 per-line OCR confidence)
    const rawLines = [
      'SuP.La Florida',
      'J.S.Fernaniez 1235-San Isidro-fcia. Bs.As',
      '013?',
      'Fecha: 14-02-98  Hora :21:09',
      'Caja : 004  Ticket : 91 Oper: 4',
      '25167  CAREON  $ 2.39',
      '4240012603 MNA ATR SENSOR  $ 4.89',
      '779043000251 CHOMP CRMA FRIGOR  $ 3.89',
      'T79392201020 FINDAPOY ERICK  $ 1.19',
      '779460000323 CHIPITS TERRABUSI  $ 0.74',
      '779004008745 TENTALIGHT  $ 1.14',
      '21598300000 0.428 X $ 15.33',
      'SALCHICHA MERCEDI$ 6,56',
      '779181342141 P.D/TOROS PHLO LI  $ 1.45',
      '77908500146 CCA COLA  $ 1.79',
      '22718700000 1.174 X$ 5.79',
      'COLITA EXFORTACIO  $ 6.80',
      '2240390000 1.152 X$ 3.29',
      'TOHATITO SELECC N  $3.79',
      '779394049502 YOGUR BB ENT L.SR  $3.15',
      '570130424125 FASTILLA ENCENCID  $4.99',
      '779594061100 LECHE DESC L.SRNS  $ 0.79',
      '779394025001 YOGLIR DES BTD SER  $ 0.99',
      'T79698900071 PAN DIET BIMBO  $ 1.65',
      'TOTAL  $  46.20',
      'Kastercard  $ 46.20',
      'Cliente : 5399012586250832',
      'CAMBIO  $ 0.0o',
      'Productos: 16 Cajer0: 55 CARRO.MONICA',
      'Muchas Gracias Por Su Preferencia',
      'A CONSLUIMTDOR FINAL',
    ];

    const observation = {
      fullText: rawLines.join('\n'),
      lines: rawLines.map((text, idx) => ({
        text,
        left: 20,
        top: idx * 30,
        right: 420,
        bottom: idx * 30 + 20,
        hasBox: true,
        confidence: 0.66,
      })),
    };

    // Act
    const parsed = parseArgentineReceiptFromOcr(observation);

    // Assert
    expect(parsed.purchaseDate).toBe('1998-02-14');
    expect(parsed.items).toHaveLength(16);

    const totalSum =
      Math.round(parsed.items.reduce((acc, item) => acc + (item.price ?? 0), 0) * 100) / 100;
    expect(totalSum).toBe(46.2);

    // Every structurally clean priced item must NOT trigger false review warnings from 0.66 dot-matrix glyph confidence
    for (const item of parsed.items) {
      expect(item.confidence).toBeGreaterThanOrEqual(0.75);
    }

    expect(parsed.items[0]).toMatchObject({ name: 'Carbón', price: 2.39, location: 'other' });
    expect(parsed.items[1]).toMatchObject({ name: 'Mna atr sensor', price: 4.89, location: 'other' });
    expect(parsed.items[2]).toMatchObject({
      name: 'Chomp crema Frigor',
      barcode: '7790430002516',
      price: 3.89,
      location: 'freezer',
    });
    expect(parsed.items[3]).toMatchObject({
      name: 'Pindapoy brick',
      barcode: '7793922010204',
      price: 1.19,
    });
    expect(parsed.items[4]).toMatchObject({
      name: 'Chipits Terrabusi',
      barcode: '7794600003235',
      price: 0.74,
    });
    expect(parsed.items[6]).toMatchObject({
      name: 'Salchicha mercedi',
      quantity: 0.428,
      unit: 'kg',
      price: 6.56,
      location: 'fridge',
    });
    expect(parsed.items[7]).toMatchObject({
      name: 'Paso de los Toros pomelo light',
      barcode: '7791813421412',
      price: 1.45,
    });
    expect(parsed.items[8]).toMatchObject({ name: 'Coca Cola', price: 1.79 });
    expect(parsed.items[9]).toMatchObject({
      name: 'Colita exportación',
      quantity: 1.174,
      unit: 'kg',
      price: 6.8,
      location: 'fridge',
    });
    expect(parsed.items[10]).toMatchObject({
      name: 'Tomatito selección n',
      quantity: 1.152,
      unit: 'kg',
      price: 3.79,
      location: 'fridge',
    });
    expect(parsed.items[11]).toMatchObject({
      name: 'Yogur bebible entero La Serenísima',
      price: 3.15,
      location: 'fridge',
    });
    expect(parsed.items[12]).toMatchObject({
      name: 'Pastilla encendido',
      price: 4.99,
      location: 'other',
    });
    expect(parsed.items[13]).toMatchObject({
      name: 'Leche descremada La Serenísima',
      price: 0.79,
      location: 'fridge',
    });
    expect(parsed.items[14]).toMatchObject({
      name: 'Yogur descremado batido Ser',
      barcode: '7793940250019',
      price: 0.99,
      location: 'fridge',
    });
    expect(parsed.items[15]).toMatchObject({
      name: 'Pan diet Bimbo',
      barcode: '7796989000713',
      price: 1.65,
    });
  });

  it('should_parse_hasar_barcode_price_above_description_and_ignore_ocr_subtotal_and_cancellations', () => {
    // Arrange: La Genovesa Hasar fiscal format
    const hasarTicket = [
      'La Genovesa',
      '779808568014  (21.00)  28.00',
      'JUGO CITRIC NARANJA',
      '7793940135296.000 X 12,47  74.82',
      'YOGUR SER CEREAL  (21.00)',
      '779394013529 -2.000 X 12.47  -24,94',
      'YOGUR SER CEREAL  (21.00)',
      'Subsot.  77,88',
      'Ssbtot.  77.88',
      'Subtol.  77.88',
      'TOTAL  $  77.88',
    ].join('\n');

    // Act
    const parsed = parseArgentineReceiptFromOcr({ fullText: hasarTicket, lines: [] });

    // Assert: 2 real items, zero Subsot/Ssbtot/Subtol noise, cancelled line skipped
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      name: 'Jugo citric naranja',
      barcode: '7798085680141',
      quantity: 1,
      price: 28,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Yogur Ser cereal',
      quantity: 6,
      unit: 'unidad',
      price: 74.82,
      location: 'fridge',
    });
  });

  it('should_parse_4_decimal_pos_multipliers_and_subtotal_s_desc_with_negative_dollar_discounts', () => {
    // Arrange Case 1: Día Argentina SA (Ley 27.743 + 4-decimal quantity & unit price)
    const diaTicket = [
      'DIA ARGENTINA SA',
      'CUIT :30685849751',
      'AV DEL LIBERTADOR 6761 (BELGRAN',
      'NÚÑEZ',
      'IVA RESPONSABLE INSCRIPTO',
      'TIQUE FACTURA B NUM. 04712 - 00116390',
      'FECHA: 08-01-2025 HORA:20:56:02',
      'Nro transaccion: 005090200859836',
      'A CONSUMIDOR FINAL',
      'Cant./Precio Unit.',
      'Descripcion (%IVA) [%BI ] IMPORTE',
      '1,0000 x   3100,0000',
      'GASEOSA COCA SIN AZU (21,00)   3100,00',
      'TOTAL                          3100,00',
      'REG. TRANSPARENCIA FISCAL AL CONSUMIDOR',
      'IVA CONTENIDO                   538,02',
    ].join('\n');

    const parsedDia = parseArgentineReceiptFromOcr({ fullText: diaTicket, lines: [] });

    expect(parsedDia.merchant).toBe('DIA ARGENTINA SA');
    expect(parsedDia.purchaseDate).toBe('2025-01-08');
    expect(parsedDia.items).toHaveLength(1);
    expect(parsedDia.items[0]).toMatchObject({
      name: 'Gaseosa coca sin azúcar',
      quantity: 1,
      unit: 'unidad',
      price: 3100,
    });

    // Arrange Case 2: Factura B 2026 with 4-decimal thousands unit price + Subtotal s/desc + "$ -amount" discounts
    const facturaB2026 = [
      'Inicio de Actividades: 2016-04-01',
      'Responsable Inscripto',
      'A CONSUMIDOR FINAL',
      'Mesa: 12',
      'Mozo: Nelson',
      '9/5/2026 19:41   Nro.: 00012-00030363',
      'Factura B',
      'ORIGINAL (Cod. 006)',
      'Cantidad x Precio Unit.',
      '6,000 x $ 4.300,0000',
      'Cubierto                      $ 25.800,00',
      '1,000 x $ 20.700,0000',
      'Provoleta                     $ 20.700,00',
      'Subtotal s/desc:              $ 46.500,00',
      'Desc Happy Hour               $ -34.440,00',
      'TOTAL:                        $ 12.060,00',
    ].join('\n');

    const parsedFacturaB = parseArgentineReceiptFromOcr({ fullText: facturaB2026, lines: [] });

    expect(parsedFacturaB.purchaseDate).toBe('2026-05-09');
    expect(parsedFacturaB.items).toHaveLength(2);
    expect(parsedFacturaB.items[0]).toMatchObject({
      name: 'Cubierto',
      quantity: 6,
      unit: 'unidad',
      price: 25800,
    });
    expect(parsedFacturaB.items[1]).toMatchObject({
      name: 'Provoleta',
      quantity: 1,
      unit: 'unidad',
      price: 20700,
    });
  });

  it('should_parse_carrefour_2_line_wrapped_first_item_40_char_truncated_weight_and_2do60_promo', () => {
    // Arrange: Carrefour Vicente López (wrapped 20+20 char first item + EAN below + 4-decimal multiplier + X 500 GRS continuation)
    const carrefourVteLopez = [
      '2 -CARREFOUR.',
      'VICENTE LOPEZ.',
      'Orientacion al Consumidor Pcia',
      'INC S.A.',
      'CUIT Nro.: 30-68731043-4',
      'IVA RESPONSABLE INSCRIPTO',
      'A CONSUMIDOR FINAL',
      'P.V. Nro.: 0153   Nro. T. 00220344',
      'Fecha 17/03/19    Hora 10:48:36',
      'MERMELADA DE ROSA MO',
      'SQUETA EL BROCAL X 4',
      '7798088960363               158.00',
      '2,0000 * 120,0000',
      'PAN ARTESANAL BIMBO',
      'X 500 GRS',
      '7796989008542               240.00',
      '2do60%-PAN BLAN-BIM',
      'BONIF.                       72.00',
      'RECARGO VISA 2 CUOTAS CON    29.37',
      'TOTAL                       355,37',
    ].join('\n');

    // Act
    const parsed = parseArgentineReceiptFromOcr({ fullText: carrefourVteLopez, lines: [] });

    // Assert
    expect(parsed.merchant).toBe('2 -CARREFOUR.');
    expect(parsed.purchaseDate).toBe('2019-03-17');
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      name: 'Mermelada de rosa mosqueta el brocal',
      barcode: '7798088960363',
      quantity: 1,
      unit: 'unidad',
      price: 158,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Pan artesanal Bimbo 500g',
      barcode: '7796989008542',
      quantity: 2,
      unit: 'unidad',
      price: 240,
    });
  });

  it('should_parse_hasar_slash_multiplier_and_inline_vat_on_multiplier_without_matching_dates', () => {
    // Arrange Case 1: Doña Salta (spaced title, TELEF., 4-decimal multiplier with inline "(21.00)")
    const donaSalta = [
      'D O Ñ A   S A L T A',
      'SUONE S.A.',
      'C.U.I.T. Nro.: 30711372322',
      'TELEF.: 0387-4321921',
      'IVA RESPONSABLE INSCRIPTO',
      'FECHA : 23-08-15   HORA : 23:12:46',
      '2.000x12.0000      (21.00)',
      'CUBIERTOS                    24.00',
      '4.000x13.0000      (21.00)',
      'EMPANADA DE CARNE            52.00',
      'TOTAL                      $253.00',
    ].join('\n');

    const parsedSalta = parseArgentineReceiptFromOcr({ fullText: donaSalta, lines: [] });

    expect(parsedSalta.merchant).toBe('DOÑA SALTA');
    expect(parsedSalta.purchaseDate).toBe('2015-08-23');
    expect(parsedSalta.items).toHaveLength(2);
    expect(parsedSalta.items[0]).toMatchObject({ name: 'Cubiertos', quantity: 2, price: 24 });
    expect(parsedSalta.items[1]).toMatchObject({ name: 'Empanada de carne', quantity: 4, price: 52 });

    // Arrange Case 2: Pinamar Hasar with "/" multiplier ("2.000 / 39.00")
    const pinamarTicket = [
      'ANDRADE NAHUEL HORACIO',
      'C.U.I.T. Nro : 23-33086889-9',
      'Fecha : 20-05-17   Hora : 23:37:45',
      'EMPANADA ATN      (21.00)   31.00',
      '2.000 / 39.00',
      'AQ PERA 500 CC    (21.00)   78.00',
      'TOTAL                      109.00',
    ].join('\n');

    const parsedPinamar = parseArgentineReceiptFromOcr({ fullText: pinamarTicket, lines: [] });

    expect(parsedPinamar.purchaseDate).toBe('2017-05-20');
    expect(parsedPinamar.items).toHaveLength(2);
    expect(parsedPinamar.items[0]).toMatchObject({ name: 'Empanada atún', quantity: 1, price: 31 });
    expect(parsedPinamar.items[1]).toMatchObject({ name: 'Aq pera 500ml', quantity: 2, price: 78 });
  });

  it('should_parse_afip_electronic_invoices_factura_a_b_c_with_wrapped_rows_and_overlapped_columns', () => {
    // Arrange Case 1: Mendoza Vinos Boutique (Factura B with clean tabular columns)
    const facturaBMendoza = [
      'Razon Social: Mendoza Vinos Boutique   B',
      'Domicilio Comercial: Av. San Martín 220, Mendoza, Mendoza',
      'Condicion IVA: Responsable Inscripto',
      'CUIT: 30430433640',
      'Codigo: 006',
      'Punto de Venta: 09247',
      'Comp. Nro: 00012006',
      'Fecha Emision: 24/06/2025',
      'Apellido y Nombre / Razon Social: Florencia Duarte',
      'Documento: CUIT 30242924785',
      'Codigo  Descripcion  Cantidad  U. Medida  Precio Unit. (ARS)  % Bonif  Imp. Bonif. (ARS)  Subtotal (ARS)',
      'VIN-002  Vino Blanco Seco Chardonnay 2024  10  unidades  29.119,86  0%  0,00  291.198,60',
      '0002  Productos varios  1  unidades  67.946,34  0%  0,00  67.946,34',
      'Importes',
      'Importe Neto ($)  296.814,00',
      'IVA ($)  62.330,94',
      'Otros ($)  0,00',
      'Total ($)  359.144,94',
      'CAE: 62581251472990',
      'Vencimiento CAE: 20/07/2025',
    ].join('\n');

    const parsedMendoza = parseArgentineReceiptFromOcr({ fullText: facturaBMendoza, lines: [] });

    expect(parsedMendoza.merchant).toBe('Mendoza Vinos Boutique');
    expect(parsedMendoza.purchaseDate).toBe('2025-06-24');
    expect(parsedMendoza.items).toHaveLength(2);
    expect(parsedMendoza.items[0]).toMatchObject({
      name: 'Vino Blanco Seco Chardonnay 2024',
      quantity: 10,
      unit: 'unidad',
      price: 291198.6,
    });
    expect(parsedMendoza.items[1]).toMatchObject({
      name: 'Productos varios',
      quantity: 1,
      unit: 'unidad',
      price: 67946.34,
    });

    // Arrange Case 2: Óptica Moderna S.R.L. (3-line wrapped description + touching columns "unidades178.024,89" & "0,0D78.024,89")
    const facturaOptica = [
      'Óptica Moderna S.R.L.',
      'Comprobante  Fecha: 01/02/2025',
      'Codigo: 006  Comp. Nro: 00129-00013370',
      'Emisor',
      'Razon Social: Óptica Moderna S.R.L.',
      'CUIT: 30119509641',
      'Receptor',
      'Razon Social: María López',
      'Codigo  Descripcion  Cantidad  U.  Precio  %  Imp.  Subtotal',
      'Medida  Unit. (ARS)  Bonif  Bonif. (ARS)  (ARS)',
      'ARO-001  Armazón de acero inoxidable  1  unidades178.024,89  0%  0,0D78.024,89',
      'con montura sport, color plata',
      'mate',
      'Importes',
      'Importe Neto ($)  161.108,50',
      'IVA ($)  16.916,39',
      'Total ($)  178.024,89',
    ].join('\n');

    const parsedOptica = parseArgentineReceiptFromOcr({ fullText: facturaOptica, lines: [] });

    expect(parsedOptica.merchant).toBe('Óptica Moderna S.R.L.');
    expect(parsedOptica.purchaseDate).toBe('2025-02-01');
    expect(parsedOptica.items).toHaveLength(1);
    expect(parsedOptica.items[0]).toMatchObject({
      name: 'Armazón de acero inoxidable con montura sport, color plata mate',
      quantity: 1,
      unit: 'unidad',
      price: 178024.89,
    });

    // Arrange Case 3: Suministros Médicos Córdoba S.A. (Factura A with multi-line item + multiple items + CAE footer)
    const facturaACordoba = [
      'Factura A  Suministros Médicos Córdoba S.A.',
      'Codigo: 001  Fecha: 07/01/2026',
      'Emisor',
      'Razon Social: Suministros Médicos Córdoba S.A.',
      'CUIT: 30414294967',
      'Receptor',
      'Razon Social: Serigrafía y Comunicación S.R.L.',
      'Codigo  Descripcion  Cantidad  U. Medida  Precio Unit. (ARS)  % Bonif  Imp. Bonif. (ARS)  Subtotal (ARS)',
      'CGS-010  Actualización de listado de seguros de salud  1  unidades  26.740,00  0%  0,00  26.740,00',
      '(actualización trimestral)',
      'AGQ-010  Herbicida glifosato 41% SL, 10L  3  unidades  240.660,00  0%  0,00  721.980,00',
      'ANT-003  Antibiótico de amplio espectro  1  unidades  201.552,75  0%  0,00  201.552,75',
      'Importes',
      'Importe Neto ($)  950.272,75',
      'IVA ($)  240.068,38',
      'Total ($)  1.190.341,13',
      'CAE: 26285713187915',
    ].join('\n');

    const parsedCordoba = parseArgentineReceiptFromOcr({ fullText: facturaACordoba, lines: [] });

    expect(parsedCordoba.merchant).toBe('Suministros Médicos Córdoba S.A.');
    expect(parsedCordoba.purchaseDate).toBe('2026-01-07');
    expect(parsedCordoba.items).toHaveLength(3);
    expect(parsedCordoba.items[0]).toMatchObject({
      name: 'Actualización de listado de seguros de salud (actualización trimestral)',
      quantity: 1,
      price: 26740,
    });
    expect(parsedCordoba.items[1]).toMatchObject({
      name: 'Herbicida glifosato 41% SL, 10L',
      quantity: 3,
      price: 721980,
    });
    expect(parsedCordoba.items[2]).toMatchObject({
      name: 'Antibiótico de amplio espectro',
      quantity: 1,
      price: 201552.75,
    });
  });

  it('should_recover_tilted_coto_shifted_discounts_and_promo_prices_plus_faded_decimal_and_postline_ean', () => {
    // Arrange Case 1: Tilted Coto where "-1425,00" drifted onto MED.PATY.EXP. and positive prices drifted onto MERCADO PAGO rows
    const tiltedCoto = [
      'SOPA NISSINRAME N CARNE PAQ 85 GM',
      '0000210922 07891079012215',
      'MERCADO PAGO 25  3931,20',
      '6,000 x 950,00  -982,80',
      'MORIXE',
      '000059478 07790199604747',
      'MERCADO PAGO 25%-V MI  5700.00',
      'MED.PATY.EXP.  -1425,00',
      '0000578682 07790670052371',
      'MERCADO PAGO 25X - V [M)  3479,',
      'TOTAL  13110,20',
    ].join('\n');

    const parsedCoto = parseArgentineReceiptFromOcr({ fullText: tiltedCoto, lines: [] });

    expect(parsedCoto.items).toHaveLength(3);
    expect(parsedCoto.items[0]).toMatchObject({
      name: 'Sopa Nissin ramen carne 85g',
      barcode: '7891079012215',
      price: 3931.2,
    });
    expect(parsedCoto.items[1]).toMatchObject({
      name: 'Morixe',
      quantity: 6,
      price: 5700,
    });
    expect(parsedCoto.items[2]).toMatchObject({
      name: 'Medallones Paty exp',
      barcode: '7790670052371',
      price: 3479,
    });

    // Arrange Case 2: Carrefour post-line standalone EAN-13 + Jumbo PET 1.75 (21,00) + faded "$ 3.9" + split Easy barcode
    const mixedThermal = [
      'Carrefour',
      'Fecha 03/02/25',
      'GASEOSA COLA REGULAR COCA COLA LATA X 35',
      '1x 1500,00 (21.00%)  1500.00',
      '7790895000232',
      'CERVEZA DUNKEL MECKLENBURGERX 500 CC',
      '1x 1190,00 (21.00%)  1190.00',
      '4015042111214',
      'gaseosa COCA COLA Zero 1,75lt PET 1.75 (21,00)',
      '1x3.100,00 / 7790895012259  3.100,00',
      'PDQ SET 8 COLGADORES MADERA AUO  ,00)',
      '1x11.995,00 / 20820042014 14  g65,00',
      '779043000251 CHOMP CRMA FRIGOR  $ 3.9',
      'TOTAL  17788,90',
    ].join('\n');

    const parsedMixed = parseArgentineReceiptFromOcr({ fullText: mixedThermal, lines: [] });

    expect(parsedMixed.items).toHaveLength(5);
    expect(parsedMixed.items[0]).toMatchObject({
      name: 'Gaseosa cola regular Coca Cola lata',
      barcode: '7790895000232',
      price: 1500,
    });
    expect(parsedMixed.items[1]).toMatchObject({
      name: 'Cerveza dunkel Mecklenburger 500ml',
      barcode: '4015042111214',
      price: 1190,
    });
    expect(parsedMixed.items[2]).toMatchObject({
      barcode: '7790895012259',
      quantity: 1,
      price: 3100,
    });
    expect(parsedMixed.items[3]).toMatchObject({
      name: 'Pdq set 8 colgadores madera auo',
      barcode: '2082004201414',
      quantity: 1,
      price: 11995,
    });
    expect(parsedMixed.items[4]).toMatchObject({
      name: 'Chomp crema Frigor',
      price: 3.9,
    });
  });

  it('should_harden_afip_invoices_against_ocr_split_headers_side_by_side_issuers_occluded_millions_and_missing_qty', () => {
    // Arrange Case 1: Software Innovators (00004-00009536) space-split headers + unidad s270. 150, 00 occluded 1M
    const afipOccluded = [
      'Factura A  Codigo: 001  Fecha: 01/02/2025',
      'Emisor',
      'Razon Social: Software Innovators',
      'Receptor',
      'Razon Social: Laura Benítez',
      'Codi go  Descripcion  Canti dad  Precio  Imp .  Subtotal',
      'Medi da  Unit. (ARS)  Bonif  Boni f.  (ARS)',
      'APP-OI  Desarrollo de app de streaming  1  unidad  s270. 150, 00  0302 0.150,00',
      'de contenido multimedia',
      'APP-OO  Auditoría de seguridad de  1  unidad  s534. 800, 00  o, 4.800, 00',
      'aplicaciones móviles',
      'Importes',
      'Importe Neto  1. 804. 950, oo',
      'IVA  379. 039, 50',
      'rotal ($)  2.183. 989, 50',
    ].join('\n');

    const parsedOccluded = parseArgentineReceiptFromOcr({ fullText: afipOccluded, lines: [] });

    expect(parsedOccluded.merchant).toBe('Software Innovators');
    expect(parsedOccluded.purchaseDate).toBe('2025-02-01');
    expect(parsedOccluded.items).toHaveLength(2);
    expect(parsedOccluded.items[0]).toMatchObject({
      name: 'Desarrollo de app de streaming de contenido multimedia',
      quantity: 1,
      price: 1270150,
    });
    expect(parsedOccluded.items[1]).toMatchObject({
      name: 'Auditoría de seguridad de aplicaciones móviles',
      quantity: 1,
      price: 534800,
    });

    // Arrange Case 2: Side-by-side Emisor/Receptor Razon Social + "mes" bare-dot occlusion + missing quantity recovery ("304" in desc)
    const afipSideBySide = [
      'Factura B  Codigo: 006  Fecha: 29/06/2025',
      'Razon Social: Laminados Industriales  Razon Social: Taller Rápido Rossi S.R.L.',
      'Domicilio: Av. Libertad 500, Córdoba',
      'Codigo  Descripcion  Cantidad  U. Medida  Precio Unit. (ARS)  % Bonif  Imp. Bonif. (ARS)  Subtotal (ARS)',
      'LAM-003  Tubería de acero inoxidable 304  m2  25.479,88  0,00  509.597,60',
      'SRV-02  Capacitación mensual  1  mes  .096.340,00  0,00  096.340,00',
      'Importes',
      'Importe Neto ($)  1.327.221,16',
      'Total ($)  1.605.937,60',
    ].join('\n');

    const parsedSide = parseArgentineReceiptFromOcr({ fullText: afipSideBySide, lines: [] });

    expect(parsedSide.merchant).toBe('Laminados Industriales');
    expect(parsedSide.purchaseDate).toBe('2025-06-29');
    expect(parsedSide.items).toHaveLength(2);
    expect(parsedSide.items[0]).toMatchObject({
      name: 'Tubería de acero inoxidable 304',
      quantity: 20,
      price: 509597.6,
    });
    expect(parsedSide.items[1]).toMatchObject({
      name: 'Capacitación mensual',
      quantity: 1,
      price: 1096340,
    });
  });

  it('should_merge_ordered_multi_photo_supermarket_receipt_deduplicating_overlaps_healing_clipped_edges_and_stitching_split_items', () => {
    // Arrange: 3 ordered photos (top -> middle -> bottom) of a long supermarket ticket
    const photo1: OcrReceiptObservation = {
      fullText: [
        'CARREFOUR',
        'CUIT 30-68731043-4',
        'Fecha 15/06/2025',
        'LECHE ENT SERENISIMA 1L   1.550,00',
        'ARROZ GALLO ORO 1KG   2.100,00',
        'FIDEOS MATARAZZO 500G',
      ].join('\n'),
      lines: [],
    };
    const photo2: OcrReceiptObservation = {
      fullText: [
        'ARROZ GALLO ORO 1KG   2.100,00',
        'FIDEOS MATARAZZO 500G   1.850,00',
        'ACEITE NATURA 900ML   2.900,00',
        '2,0000 x 1.250,0000',
      ].join('\n'),
      lines: [],
    };
    const photo3: OcrReceiptObservation = {
      fullText: [
        'YERBA PLAYADITO 500G   2.500,00',
        'PAN LACTAL BIMBO   1.200,00',
        'TOTAL   12.100,00',
      ].join('\n'),
      lines: [],
    };

    // Act
    const parsed = parseArgentineReceiptFromMultiOcr([photo1, photo2, photo3]);

    // Assert
    expect(parsed.merchant).toBe('CARREFOUR');
    expect(parsed.purchaseDate).toBe('2025-06-15');
    expect(parsed.items).toHaveLength(6);
    expect(parsed.items[0]).toMatchObject({
      name: 'Leche entera serenisima 1L',
      quantity: 1,
      price: 1550,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Arroz gallo oro 1kg',
      quantity: 1,
      price: 2100,
    });
    expect(parsed.items[2]).toMatchObject({
      name: 'Fideos matarazzo 500g',
      quantity: 1,
      price: 1850,
    });
    expect(parsed.items[3]).toMatchObject({
      name: 'Aceite Natura 900ml',
      quantity: 1,
      price: 2900,
    });
    expect(parsed.items[4]).toMatchObject({
      name: 'Yerba Playadito 500g',
      quantity: 2,
      unit: 'unidad',
      price: 2500,
    });
    expect(parsed.items[5]).toMatchObject({
      name: 'Pan lactal Bimbo',
      quantity: 1,
      price: 1200,
    });

    const totalSum =
      Math.round(parsed.items.reduce((acc, item) => acc + (item.price ?? 0), 0) * 100) / 100;
    expect(totalSum).toBe(12100);
  });

  it('should_parse_multi_page_afip_electronic_invoice_with_repeated_table_header_on_page_2', () => {
    // Arrange: 2-page AFIP Factura A where page 2 repeats the column header
    const page1: OcrReceiptObservation = {
      fullText: [
        'Factura A  Distribuidora Sur S.A.',
        'Codigo: 001  Fecha: 12/08/2025',
        'Emisor',
        'Razon Social: Distribuidora Sur S.A.',
        'CUIT: 30712345678',
        'Receptor',
        'Razon Social: Almacen Central S.R.L.',
        'Codigo  Descripcion  Cantidad  U. Medida  Precio Unit. (ARS)  % Bonif  Imp. Bonif. (ARS)  Subtotal (ARS)',
        'ALM-001  Aceite de oliva extra virgen 1L  4  unidades  12.500,00  0%  0,00  50.000,00',
        'ALM-002  Harina de trigo 000 x 25kg  2  unidades  25.000,00  0%  0,00  50.000,00',
        'Importes',
        'Subtotal  100.000,00',
      ].join('\n'),
      lines: [],
    };
    const page2: OcrReceiptObservation = {
      fullText: [
        'Factura A  Distribuidora Sur S.A.',
        'Codigo  Descripcion  Cantidad  U. Medida  Precio Unit. (ARS)  % Bonif  Imp. Bonif. (ARS)  Subtotal (ARS)',
        'ALM-003  Yerba mate tradicional 1kg  10  unidades  4.500,00  0%  0,00  45.000,00',
        'ALM-004  Leche larga vida entera 1L  12  unidades  1.500,00  0%  0,00  18.000,00',
        'Importes',
        'Importe Neto ($)  163.000,00',
        'IVA ($)  34.230,00',
        'Total ($)  197.230,00',
        'CAE: 75321987654321',
      ].join('\n'),
      lines: [],
    };

    // Act
    const parsed = parseArgentineReceiptFromMultiOcr([page1, page2]);

    // Assert
    expect(parsed.merchant).toBe('Distribuidora Sur S.A.');
    expect(parsed.purchaseDate).toBe('2025-08-12');
    expect(parsed.items).toHaveLength(4);
    expect(parsed.items[0]).toMatchObject({
      name: 'Aceite de oliva extra virgen 1L',
      quantity: 4,
      price: 50000,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Harina de trigo 000 x 25kg',
      quantity: 2,
      price: 50000,
    });
    expect(parsed.items[2]).toMatchObject({
      name: 'Yerba mate tradicional 1kg',
      quantity: 10,
      price: 45000,
    });
    expect(parsed.items[3]).toMatchObject({
      name: 'Leche larga vida entera 1L',
      quantity: 12,
      price: 18000,
    });
  });

  it('should_parse_real_device_two_ticket_batch_carrefour_plus_easy_without_truncating_photo_2_or_leaking_thumbnails', () => {
    // Arrange: Exact ML Kit OCR text captured on Android (Photo 1 = Carrefour, Photo 2 = Easy Palermo + Google Images thumbnails)
    const photo1Carrefour: OcrReceiptObservation = {
      fullText: [
        '7.96',
        ') nfobae',
        '015 SAN MHARTIN',
        'AV.SAN MARTIN 420',
        'INC SA  CUIT Nro:30-68731043-4',
        'I8CN 30-68731043-4',
        'Intcto acttvtdsd comerctal: 11/30/ 1995',
        'ORIENTACIDN AL CONSUMIDOR',
        'SAN NARTIN',
        'CELU 11-6655-7030 / 0-S00-666-1518',
        'IVA RESPONSABLE INSCRIPTO',
        'FACTURA B (Cod.006)',
        'P.V. Nro.14335  Nro T. 00142012',
        'Fecha 06/11/24  Hora 16:05:47',
        'Caje 0012  Cajero/a: ANALIA MAR',
        'MINES CESAR',
        'AV. SAN JUAN 3145 3C',
        'DNI: 98765432',
        'Consumtdor final',
        'Bebidas',
        'GASEOSA COLA REGULAR coCA COLA LATA X 35',
        '1x 1500,00 (21.005)-(16.37%]  1500.00',
        '7790895000232',
        'CERVEZA DUNKEL MECKLENBURGERX 500 CC',
        '1x 1190,00 (21.00ON)-[15.30]  1190.00',
        '4015042111214',
        'SUBTOTAL SIN DESCUENTOS  $ 2690,00',
        'TOTAL  2690.00',
        'REGIMEN DE TRANSPARENCIA FISCAL AL CONSUMIDOR',
        'IVA Contenido  427.59',
        'Pago EFECTIVO  $ 2690,00',
        'FACTURA ELECTRONICA',
        'CAE 74454216986289  Vto: 16/11/24',
      ].join('\n'),
      lines: [],
    };

    const photo2Easy: OcrReceiptObservation = {
      fullText: [
        '2.35',
        'Clarin.com  X',
        'easy',
        'Cenoosud',
        'EASY PALERMO',
        '0D S.A,',
        'ACOM  30 o0360763 - IIBE - CH: 902-30590360763',
        'A.BA.  Bullrich 345',
        'IVA RESPONSABLE INSCRIP10',
        '29  NRO.COMP: 08353-00124170  Orga',
        'NBh024 15:43: 49',
        'U.TICKET: 144  PAIERO: 417961',
        'COND  CONTADO',
        'FACTURA B',
        'ORIGINAL (Cod, 006)',
        'Consumidor Final',
        'CAJA PLASTICA PARA ZAPATOS X3 (21,00)',
        '4x9.900,007 7791231103174  39.600,00',
        'OFF! FAMILY AEROSOL 165ML (21,00)  12.990,00',
        '2x6,495,00 / 7790520009494',
        'POQ SET 8 COLGADORES MADERA GRADO C. (2o0',
        '1x11.995,00 / 2082004201414',
        'SUBTOTAL SIN DESCUENTOS  64.585,00',
        'TOTAL  64.585,00',
        'REGIMEN DE TRANSPARENCIA FISCAL AL CONSUMIDOR',
        '(LEY 27.743)  11.208,97',
        'VISA GALICIA',
        '< Compartir  Guardar',
        'JA PLASTICA PARA ZAPATOS X3 (21.00)  GRIENTACTON AL CONSLUMIDOR',
        '4x9.900, 007  791231103174  39,600,00  SAN HARTIN',
        'BAMTLY AERSL I(21,00)  12.590,00  CELL 11-6E55-7030 / 0-800-666-1518',
      ].join('\n'),
      lines: [],
    };

    // Act
    const parsed = parseArgentineReceiptFromMultiOcr([photo1Carrefour, photo2Easy]);

    // Assert
    expect(parsed.merchant).toBe('Carrefour + Easy');
    expect(parsed.purchaseDate).toBe('2024-11-06');
    expect(parsed.items).toHaveLength(5);
    expect(parsed.items[0]).toMatchObject({
      name: 'Gaseosa cola regular Coca Cola lata',
      barcode: '7790895000232',
      quantity: 1,
      price: 1500,
    });
    expect(parsed.items[1]).toMatchObject({
      name: 'Cerveza dunkel Mecklenburger 500ml',
      barcode: '4015042111214',
      quantity: 1,
      price: 1190,
    });
    expect(parsed.items[2]).toMatchObject({
      name: 'Caja plastica para zapatos x3',
      barcode: '7791231103174',
      quantity: 4,
      price: 39600,
    });
    expect(parsed.items[3]).toMatchObject({
      name: 'Off! family aerosol 165ml',
      barcode: '7790520009494',
      quantity: 2,
      price: 12990,
    });
    expect(parsed.items[4]).toMatchObject({
      name: 'Poq set 8 colgadores madera grado c',
      barcode: '2082004201414',
      quantity: 1,
      price: 11995,
    });
  });

  it('should_parse_real_device_two_ticket_batch_la_florida_plus_carrefour_ignoring_status_bar_and_thumbnails', () => {
    // Arrange: Exact ML Kit OCR text captured on Android (Photo 1 = Sup. La Florida + thumbnails, Photo 2 = Carrefour)
    const photo1LaFlorida: OcrReceiptObservation = {
      fullText: [
        '29.2',
        'x) X  X',
        'SuP.La Florida',
        'J.8.fernaniez 1236-San Isidro-fcia.Bs.As',
        '0137',
        'Fecha: 14-02-98  Hora :21:09',
        'Caja : 004  Ticket : 91 Oper : 94',
        '25167  CAREOH  $ 2.39',
        '4740012603 MNA ATR SENSOR  $ 4.89',
        '779043000231 CHOMP CRMA FRIGOR  $ 3.89',
        '779392201020 FINDAPOY ERICK  $ 1.19',
        '779460000323 CHIPITS TERRAEUSI  $ 0.74',
        '779004008745 TENTALIGHT  $ 1.14',
        '21598500000 0.428 X $ 15.33',
        'SALCHICHA MERCEDI  $ 6.56',
        '779181342141 P.D/TOROS PHLO LI  $ 1.45',
        '779089500146 C0CA COLA  $ 1.79',
        '2271870000 1.174 X$ 5.79',
        'COLITA EXFORTACIO  $ 6.80',
        '22405900000 1.152 X $3.29',
        'TOHATITO SELECC N  $ 3.79',
        '779394049502 YOGUR BB ENT L.SR  $3.15',
        '570130424I25 PASTILLA EMCENCID  $4.99',
        '779594061100 LECHE DESC L.SRVS  $ 0.79',
        '79394025001 YOGUR DES BTD SER  $0.99',
        'T79698900071 PAN DIET BIMBO  $ 1.65',
        'TOTAL  $  46.20',
        'Nastercard  $ 46.20',
        'Muchas Gracias Por Su Preferencia',
        'A CONSLIMIDOR FINAL',
        '< Compartir  A Guardar',
        '0,665 x 11599,90',
        'CUADRIL NOVILL LTO X KG  7713. 93',
      ].join('\n'),
      lines: [],
    };
    const photo2Carrefour: OcrReceiptObservation = {
      fullText: [
        'INC SA  CUIT Nro:30-68731043-4',
        'Fecha 06/11/24  Hora 16:05:47',
        'GASEOSA COLA REGULAR coCA COLA LATA X 35',
        '1x 1500,00 (21.005)-(16.37%]  1500.00',
        '7790895000232',
        'CERVEZA DUNKEL MECKLENBURGERX 500 CC',
        '1x 1190,00 (21.00ON)-[15.30]  1190.00',
        '4015042111214',
        'TOTAL  2690.00',
      ].join('\n'),
      lines: [],
    };

    // Act
    const parsed = parseArgentineReceiptFromMultiOcr([photo1LaFlorida, photo2Carrefour]);

    // Assert
    expect(parsed.merchant).toBe('SuP.La Florida + Carrefour');
    expect(parsed.items).toHaveLength(18);
    expect(parsed.items[12]).toMatchObject({ name: 'Pastilla encendido', price: 4.99 });
    expect(parsed.items[16]).toMatchObject({
      name: 'Gaseosa cola regular Coca Cola lata',
      price: 1500,
    });
    expect(parsed.items[17]).toMatchObject({
      name: 'Cerveza dunkel Mecklenburger 500ml',
      price: 1190,
    });
  });

  it('should_deduplicate_large_overlaps_strip_mid_seam_screenshot_chrome_and_pair_split_items_across_3_slices', () => {
    // Arrange: Single 16-item receipt sliced into 3 uncropped phone screenshots with 14-row overlap (>12) + UI bars + split weighed item
    const slice1: OcrReceiptObservation = {
      fullText: [
        '10:37  VoWiFi',
        'SuP.La Florida',
        'Fecha: 14-02-98  Hora :21:09',
        '25167  CAREOH  $ 2.39',
        '4740012603 MNA ATR SENSOR  $ 4.89',
        '779043000231 CHOMP CRMA FRIGOR  $ 3.89',
        '779392201020 FINDAPOY ERICK  $ 1.19',
        '779460000323 CHIPITS TERRAEUSI  $ 0.74',
        '779004008745 TENTALIGHT  $ 1.14',
        '21598500000 0.428 X $ 15.33',
        'SALCHICHA MERCEDI  $ 6.56',
        '779181342141 P.D/TOROS PHLO LI  $ 1.45',
        '779089500146 C0CA COLA  $ 1.79',
        '2271870000 1.174 X$ 5.79',
        'COLITA EXFORTACIO  $ 6.80',
        '< Compartir  Guardar',
      ].join('\n'),
      lines: [],
    };
    const slice2: OcrReceiptObservation = {
      fullText: [
        '10:37  VoWiFi',
        '779043000231 CHOMP CRMA FRIGOR  $ 3.89',
        '779392201020 FINDAPOY ERICK  $ 1.19',
        '779460000323 CHIPITS TERRAEUSI  $ 0.74',
        '779004008745 TENTALIGHT  $ 1.14',
        '21598500000 0.428 X $ 15.33',
        'SALCHICHA MERCEDI  $ 6.56',
        '779181342141 P.D/TOROS PHLO LI  $ 1.45',
        '779089500146 C0CA COLA  $ 1.79',
        '2271870000 1.174 X$ 5.79',
        'COLITA EXFORTACIO  $ 6.80',
        '22405900000 1.152 X $3.29',
      ].join('\n'),
      lines: [],
    };
    const slice3: OcrReceiptObservation = {
      fullText: [
        'TOHATITO SELECC N  $ 3.79',
        '779394049502 YOGUR BB ENT L.SR  $3.15',
        '570130424I25 PASTILLA EMCENCID  $4.99',
        '779594061100 LECHE DESC L.SRVS  $ 0.79',
        '79394025001 YOGUR DES BTD SER  $0.99',
        'T79698900071 PAN DIET BIMBO  $ 1.65',
        'TOTAL  $  46.20',
      ].join('\n'),
      lines: [],
    };

    // Act
    const parsed = parseArgentineReceiptFromMultiOcr([slice1, slice2, slice3]);

    // Assert: 16/16 exact items, zero duplicates despite 10-item (14-row) overlap & split weighed item
    expect(parsed.items).toHaveLength(16);
    const totalSum =
      Math.round(parsed.items.reduce((acc, item) => acc + (item.price ?? 0), 0) * 100) / 100;
    expect(totalSum).toBe(46.2);
    expect(parsed.items[10]).toMatchObject({
      name: 'Tomatito selección n',
      quantity: 1.152,
      unit: 'kg',
      price: 3.79,
    });
  });

  it('should_not_duplicate_items_when_photo_2_re_captures_overlapping_bottom_plus_total_and_card_slip', () => {
    // Arrange: Photo 1 already reached TOTAL; Photo 2 overlaps last 3 items + TOTAL + payment slip
    const photo1: OcrReceiptObservation = {
      fullText: [
        'CARREFOUR',
        'Fecha 15/06/2025',
        'LECHE ENT L.SR 1L   1.550,00',
        'ARROZ GALLO ORO 1KG   2.100,00',
        'ACEITE NATURA 900ML   2.900,00',
        'YERBA PLAYADITO 500G   2.500,00',
        'PAN LACTAL BIMBO   1.200,00',
        'TOTAL   10.250,00',
      ].join('\n'),
      lines: [],
    };
    const photo2: OcrReceiptObservation = {
      fullText: [
        'ACEITE NATURA 900ML   2.900,00',
        'YERBA PLAYADITO 500G   2.500,00',
        'PAN LACTAL BIMBO   1.200,00',
        'TOTAL   10.250,00',
        'VISA DEBITO   10.250,00',
        'GRACIAS POR SU COMPRA',
      ].join('\n'),
      lines: [],
    };

    // Act
    const parsed = parseArgentineReceiptFromMultiOcr([photo1, photo2]);

    // Assert
    expect(parsed.items).toHaveLength(5);
    const totalSum =
      Math.round(parsed.items.reduce((acc, item) => acc + (item.price ?? 0), 0) * 100) / 100;
    expect(totalSum).toBe(10250);
  });

  it('should_filter_out_status_bar_thumbnails_and_side_clutter_outside_user_crop_rect', () => {
    // Arrange: 1000x2000 screenshot with top status bar (y=40), receipt (x=150..850, y=300..1400),
    // side clutter (x=900..990, y=700), and bottom thumbnail (y=1700)
    const fullObservation: OcrReceiptObservation = {
      fullText: '10:32 VoWiFi\nCARREFOUR\nLECHE ENT 1L\n1.550,00\nAD NOISE\nTHUMBNAIL ITEM  9.999,00',
      lines: [
        { text: '10:32 VoWiFi', left: 20, top: 20, right: 950, bottom: 60, hasBox: true, confidence: 0.9 },
        { text: 'CARREFOUR', left: 300, top: 320, right: 650, bottom: 370, hasBox: true, confidence: 0.95 },
        { text: 'LECHE ENT 1L', left: 160, top: 520, right: 520, bottom: 560, hasBox: true, confidence: 0.94 },
        { text: '1.550,00', left: 680, top: 522, right: 840, bottom: 562, hasBox: true, confidence: 0.95 },
        { text: 'AD NOISE  500,00', left: 890, top: 700, right: 990, bottom: 740, hasBox: true, confidence: 0.9 },
        { text: 'THUMBNAIL ITEM  9.999,00', left: 160, top: 1680, right: 840, bottom: 1730, hasBox: true, confidence: 0.9 },
      ],
    };

    // Act
    const cropped = applyCropToOcrObservation(fullObservation, {
      left: 0.1,
      top: 0.12,
      right: 0.87,
      bottom: 0.75,
      imageWidth: 1000,
      imageHeight: 2000,
    });
    const parsed = parseArgentineReceiptFromOcr(cropped);

    // Assert
    expect(cropped.lines.map((l) => l.text)).toEqual(['CARREFOUR', 'LECHE ENT 1L', '1.550,00']);
    expect(parsed.merchant).toBe('CARREFOUR');
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      name: 'Leche entera 1L',
      price: 1550,
    });
  });
});
