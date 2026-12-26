import {
  DiscoveredPrinter,
  PrinterAdapter,
  UnifiedPrinterService,
} from '@billing/printer-core';
import { renderReceiptHtml, ReceiptFormatInput } from '@billing/billing-engine';
import type { PrinterConfig } from '@billing/shared-types';

/**
 * WebUSB Thermal Printer Adapter (Chrome/Edge on Windows/macOS/Android).
 * Never simulates a printer; checks actual navigator.usb support and claims a real USB interface.
 */
class WebUsbPrinterAdapter implements PrinterAdapter {
  readonly type = 'usb' as const;
  private device: any = null;
  private endpointNumber: number | null = null;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    const nav = navigator as any;
    if (!nav.usb) {
      return {
        available: false,
        reason: 'WebUSB is unavailable in this browser. Use Chrome/Edge over HTTPS/localhost or System Print.',
      };
    }
    return { available: true };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    const nav = navigator as any;
    if (!nav.usb) {
      throw new Error('WebUSB is not supported in this browser.');
    }
    const dev = await nav.usb.requestDevice({ filters: [] });
    return [
      {
        name: dev.productName || 'USB Thermal Printer',
        address: `${dev.vendorId}:${dev.productId}`,
        type: 'usb',
        supported: true,
      },
    ];
  }

  async connect(printer: PrinterConfig): Promise<void> {
    const nav = navigator as any;
    if (!nav.usb) throw new Error('WebUSB is not supported in this browser.');

    const devices: any[] = await nav.usb.getDevices();
    const [vidStr, pidStr] = printer.address.split(':');
    const target = devices.find(
      (d) => String(d.vendorId) === vidStr && String(d.productId) === pidStr
    );
    if (!target) {
      throw new Error('USB printer not paired yet. Click Scan Printers to grant USB access.');
    }

    await target.open();
    if (target.configuration === null) {
      await target.selectConfiguration(1);
    }
    const iface = target.configuration.interfaces[0];
    await target.claimInterface(iface.interfaceNumber);
    const outEp = iface.alternate.endpoints.find((ep: any) => ep.direction === 'out');
    if (!outEp) {
      throw new Error('No OUT bulk endpoint found on this USB device.');
    }
    this.device = target;
    this.endpointNumber = outEp.endpointNumber;
  }

  async disconnect(): Promise<void> {
    if (this.device) {
      await this.device.close().catch(() => undefined);
    }
    this.device = null;
    this.endpointNumber = null;
  }

  async printRaw(bytes: Uint8Array): Promise<void> {
    if (!this.device || this.endpointNumber === null) {
      throw new Error('WebUSB printer is not connected.');
    }
    await this.device.transferOut(this.endpointNumber, bytes);
  }
}

const BLE_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // Common BLE thermal printer service
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC / Microchip transparent UART
  '0000ff00-0000-1000-8000-00805f9b34fb', // Generic thermal printer service
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 / JDY serial BLE
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Star / ESC-POS BLE service
];

/**
 * Web Bluetooth BLE GATT Thermal Printer Adapter.
 * Supports BLE ESC/POS printers that expose a writable GATT characteristic.
 * Classic-only Bluetooth SPP printers are not exposed by browser Web Bluetooth APIs.
 */
class WebBluetoothPrinterAdapter implements PrinterAdapter {
  readonly type = 'bluetooth' as const;
  private device: any = null;
  private characteristic: any = null;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    const nav = navigator as any;
    if (!nav.bluetooth) {
      return {
        available: false,
        reason: 'Web Bluetooth is unavailable on this browser (use Chrome on Android/Windows over HTTPS, or System Print).',
      };
    }
    return {
      available: true,
      reason: 'Supports BLE thermal printers (make sure Bluetooth & Location are ON).',
    };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    const nav = navigator as any;
    if (!nav.bluetooth) throw new Error('Web Bluetooth is not supported in this browser.');

    let dev: any;
    try {
      dev = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: BLE_PRINTER_SERVICES,
      });
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (msg.toLowerCase().includes('cancel')) {
        throw new Error(
          'No Bluetooth printer selected. Turn ON Printer, Phone Bluetooth & Location (GPS). If your printer is Classic Bluetooth only (not BLE), use USB OTG or System Print.'
        );
      }
      throw err;
    }

    this.device = dev;
    await this.bindGattCharacteristic(dev);

    return [
      {
        name: dev.name || 'Bluetooth Thermal Printer',
        address: dev.id,
        type: 'bluetooth',
        supported: true,
      },
    ];
  }

  private async bindGattCharacteristic(dev: any): Promise<void> {
    if (!dev?.gatt) {
      throw new Error('Selected Bluetooth device does not support BLE GATT.');
    }
    const server = dev.gatt.connected ? dev.gatt : await dev.gatt.connect();
    const services: any[] = await server.getPrimaryServices();

    for (const svc of services) {
      const chars: any[] = await svc.getCharacteristics();
      const writable = chars.find(
        (c) => c.properties?.writeWithoutResponse || c.properties?.write
      );
      if (writable) {
        this.characteristic = writable;
        return;
      }
    }
    throw new Error(
      'Connected to Bluetooth device, but no writable BLE print characteristic was found. This printer may be Classic Bluetooth (SPP) only — use USB OTG or System Print.'
    );
  }

  async connect(printer: PrinterConfig): Promise<void> {
    const nav = navigator as any;
    if (!nav.bluetooth) throw new Error('Web Bluetooth is not supported in this browser.');

    if (this.device && (this.device.id === printer.address || !printer.address)) {
      await this.bindGattCharacteristic(this.device);
      return;
    }

    if (typeof nav.bluetooth.getDevices === 'function') {
      const known: any[] = await nav.bluetooth.getDevices();
      const match = known.find((d) => d.id === printer.address);
      if (match) {
        this.device = match;
        await this.bindGattCharacteristic(match);
        return;
      }
    }

    const found = await this.scan();
    if (!found.length) {
      throw new Error('Bluetooth printer not selected.');
    }
  }

  async disconnect(): Promise<void> {
    try {
      if (this.device?.gatt?.connected) {
        this.device.gatt.disconnect();
      }
    } catch {
      // ignore disconnect errors
    }
    this.characteristic = null;
  }

  async printRaw(bytes: Uint8Array): Promise<void> {
    if (!this.characteristic) {
      if (this.device) {
        await this.bindGattCharacteristic(this.device);
      } else {
        throw new Error('Bluetooth BLE printer is not connected. Tap Scan Printers first.');
      }
    }

    // Send ESC/POS payload in safe 100-byte BLE MTU chunks
    const chunkSize = 100;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const chunk = bytes.slice(offset, offset + chunkSize);
      if (this.characteristic.properties?.writeWithoutResponse && typeof this.characteristic.writeValueWithoutResponse === 'function') {
        await this.characteristic.writeValueWithoutResponse(chunk);
      } else {
        await this.characteristic.writeValue(chunk);
      }
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}

/**
 * Browser Wi-Fi adapter — browsers cannot open raw TCP port 9100 sockets directly;
 * requires the native Mobile app or System Print dialog.
 */
class WebWifiPrinterAdapter implements PrinterAdapter {
  readonly type = 'wifi' as const;

  async isAvailable(): Promise<{ available: boolean; reason?: string }> {
    return {
      available: false,
      reason: 'Browsers cannot open raw TCP:9100 sockets. Use System Print on Web or Wi-Fi ESC/POS in the Android/iOS app.',
    };
  }

  async scan(): Promise<DiscoveredPrinter[]> {
    return [];
  }

  async connect(): Promise<void> {
    throw new Error('Raw TCP:9100 Wi-Fi printing is supported in the React Native mobile app. On Web, use System Print.');
  }

  async disconnect(): Promise<void> {}

  async printRaw(): Promise<void> {
    throw new Error('Raw TCP:9100 Wi-Fi printing is unavailable in browser sandbox.');
  }
}

export const webPrinterService = new UnifiedPrinterService();
webPrinterService.registerAdapter(new WebUsbPrinterAdapter());
webPrinterService.registerAdapter(new WebBluetoothPrinterAdapter());
webPrinterService.registerAdapter(new WebWifiPrinterAdapter());

/**
 * Standard browser System Print dialog using the shared 58mm/80mm HTML receipt template.
 */
export function printViaSystemDialog(input: ReceiptFormatInput): void {
  const html = renderReceiptHtml(input);
  const win = window.open('', '_blank', 'width=420,height=640');
  if (!win) {
    throw new Error('Popup blocked. Please allow popups for printing.');
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
  }, 250);
}
