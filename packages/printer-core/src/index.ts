import type { PaperWidth, PrinterConfig, PrinterType } from '@billing/shared-types';

export interface DiscoveredPrinter {
  name: string;
  address: string;
  type: PrinterType;
  port?: number;
  supported: boolean;
  reason?: string;
}

export interface PrinterConnectionStatus {
  connected: boolean;
  printer?: PrinterConfig;
  lastError?: string;
}

export interface PrinterAdapter {
  readonly type: PrinterType;
  isAvailable(): Promise<{ available: boolean; reason?: string }>;
  scan(): Promise<DiscoveredPrinter[]>;
  connect(printer: PrinterConfig): Promise<void>;
  disconnect(): Promise<void>;
  printRaw(bytes: Uint8Array): Promise<void>;
}

export interface PrinterService {
  registerAdapter(adapter: PrinterAdapter): void;
  getAvailability(type: PrinterType): Promise<{ available: boolean; reason?: string }>;
  scanPrinters(type: PrinterType): Promise<DiscoveredPrinter[]>;
  connectPrinter(printer: PrinterConfig): Promise<void>;
  disconnectPrinter(): Promise<void>;
  getStatus(): PrinterConnectionStatus;
  printReceiptLines(lines: string[], paperWidth: PaperWidth): Promise<void>;
  testPrint(businessName: string, paperWidth: PaperWidth): Promise<void>;
}

/**
 * Encodes UTF-8/ASCII receipt lines into standard ESC/POS binary commands.
 * Uses ESC @ (init), bold emphasis on GRAND TOTAL, and GS V (partial cut).
 */
export function buildEscPosReceipt(lines: string[], paperWidth: PaperWidth): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: number[] = [];

  // ESC @ : Initialize printer
  chunks.push(0x1b, 0x40);
  // ESC M 0 : Font A (standard 32/48 cols)
  chunks.push(0x1b, 0x4d, 0x00);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const isTitle = i === 0;
    const isGrandTotal = line.includes('GRAND TOTAL');

    if (isTitle) {
      // Center + Bold + Double height
      chunks.push(0x1b, 0x61, 0x01); // ESC a 1
      chunks.push(0x1b, 0x45, 0x01); // ESC E 1 (bold)
      chunks.push(0x1d, 0x21, 0x01); // GS ! 0x01 (double height)
    } else if (isGrandTotal) {
      chunks.push(0x1b, 0x61, 0x00);
      chunks.push(0x1b, 0x45, 0x01);
      chunks.push(0x1d, 0x21, 0x01);
    } else {
      chunks.push(0x1b, 0x61, 0x00);
      chunks.push(0x1b, 0x45, 0x00);
      chunks.push(0x1d, 0x21, 0x00);
    }

    const encoded = encoder.encode(line + '\n');
    for (const b of encoded) chunks.push(b);
  }

  // Reset formatting + feed 4 lines + partial cut (GS V 66 0)
  chunks.push(0x1b, 0x45, 0x00);
  chunks.push(0x1d, 0x21, 0x00);
  chunks.push(0x1b, 0x64, 0x04); // ESC d 4
  if (paperWidth === 58 || paperWidth === 80) {
    chunks.push(0x1d, 0x56, 0x42, 0x00);
  }

  return new Uint8Array(chunks);
}

/**
 * Platform-agnostic PrinterService orchestrating Bluetooth, USB, and Wi-Fi adapters.
 */
export class UnifiedPrinterService implements PrinterService {
  private adapters = new Map<PrinterType, PrinterAdapter>();
  private status: PrinterConnectionStatus = { connected: false };

  registerAdapter(adapter: PrinterAdapter): void {
    this.adapters.set(adapter.type, adapter);
  }

  async getAvailability(type: PrinterType): Promise<{ available: boolean; reason?: string }> {
    const adapter = this.adapters.get(type);
    if (!adapter) {
      return { available: false, reason: `No ${type} adapter registered on this platform.` };
    }
    return adapter.isAvailable();
  }

  async scanPrinters(type: PrinterType): Promise<DiscoveredPrinter[]> {
    const adapter = this.adapters.get(type);
    if (!adapter) {
      throw new Error(`No ${type} printer adapter registered.`);
    }
    return adapter.scan();
  }

  async connectPrinter(printer: PrinterConfig): Promise<void> {
    const adapter = this.adapters.get(printer.type);
    if (!adapter) {
      const msg = `Printer type '${printer.type}' is not supported on ${printer.platform}.`;
      this.status = { connected: false, lastError: msg };
      throw new Error(msg);
    }
    if (this.status.connected && this.status.printer?.type) {
      const prevAdapter = this.adapters.get(this.status.printer.type);
      await prevAdapter?.disconnect().catch(() => undefined);
    }
    try {
      await adapter.connect(printer);
      this.status = { connected: true, printer };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.status = { connected: false, printer, lastError: message };
      throw err;
    }
  }

  async disconnectPrinter(): Promise<void> {
    if (this.status.printer) {
      const adapter = this.adapters.get(this.status.printer.type);
      await adapter?.disconnect();
    }
    this.status = { connected: false };
  }

  getStatus(): PrinterConnectionStatus {
    return this.status;
  }

  async printReceiptLines(lines: string[], paperWidth: PaperWidth): Promise<void> {
    if (!this.status.connected || !this.status.printer) {
      throw new Error('No thermal printer connected. Please connect a printer in Printer Settings.');
    }
    const adapter = this.adapters.get(this.status.printer.type);
    if (!adapter) {
      throw new Error(`Adapter for ${this.status.printer.type} is unavailable.`);
    }
    const bytes = buildEscPosReceipt(lines, paperWidth);
    await adapter.printRaw(bytes);
  }

  async testPrint(businessName: string, paperWidth: PaperWidth): Promise<void> {
    const width = paperWidth === 58 ? 32 : 48;
    const divider = '-'.repeat(width);
    const lines = [
      businessName.toUpperCase(),
      divider,
      'PRINTER TEST RECEIPT',
      `Paper Width: ${paperWidth}mm`,
      `Printer: ${this.status.printer?.name || 'Unknown'}`,
      `Time: ${new Date().toLocaleString()}`,
      divider,
      'ESC/POS Connection OK!',
      '',
    ];
    await this.printReceiptLines(lines, paperWidth);
  }
}
